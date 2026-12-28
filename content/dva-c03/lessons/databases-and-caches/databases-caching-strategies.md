## What is worth caching

A cache keeps a copy of data in memory, where reading it is much faster and cheaper than asking the database again. It pays off when three things are true:

- The data is **slow or expensive** to get, such as a join across several tables or a heavy calculation.
- It is read **often**.
- It **changes little**, or readers can accept a slightly old value.

Rarely read data only occupies memory. Results that are almost always unique, such as arbitrary search results, are seldom reused. And every cached value should be treated as potentially stale: decide per use how old an answer may be. A price shown on a browsing page can lag by minutes; the price charged at checkout should come from the database.

The strategy is the set of rules for **putting data into the cache** and **keeping it current**. Your code carries them out: with ElastiCache the application talks to the cache and to the database separately.

## Lazy loading

With **lazy loading** (often called cache-aside), data enters the cache only when someone asks for it:

1. Ask the cache.
2. On a **hit**, return the value.
3. On a **miss** (absent or expired), query the database.
4. Store the result in the cache and return it.

Advantages: only data that is actually requested is cached, and losing a cache node is not fatal. A replacement node starts empty, requests miss, and it fills up again, at the price of higher latency and database load meanwhile.

Disadvantages:

- **Miss penalty.** A miss costs three trips: cache, database, cache.
- **Staleness.** Nothing updates the cache when the database changes. The old value stays until it expires or is evicted.

Note also that several requests missing the same key at the same moment will each query the database, unless your code prevents it.

## Write-through

With **write-through**, the code that writes to the database also writes the new value to the cache. Cached entries are refreshed as data changes, so they are usually current, and a read after a write is usually a hit. AWS's description goes further and says write-through data is never stale, wording an exam may echo; the race shown below is why real code still sets an expiry. An entry can also expire, be evicted or vanish with a replaced node, and the next read then misses.

The costs:

- **Write penalty.** Each write takes two trips. Users usually tolerate a slower save better than a slower page.
- **Missing data.** A new or replaced node is empty, and an item returns only when it is next written.
- **Cache churn.** Data gets cached that nobody ever reads.

The first gap is filled by also using lazy loading for reads. The second is limited by expiry.

## Time to live

A **TTL** is how long a key lives before it expires; a read of an expired key behaves as a miss. Memcached takes seconds; Valkey and Redis OSS accept seconds or milliseconds.

Adding a TTL to every write combines the strengths of both strategies: unused entries disappear, and a value that was somehow missed by an update cannot stay wrong forever. It does **not** guarantee freshness. It only bounds how long a stale value can survive. Choose the TTL from how stale the data may acceptably be: short for fast-changing values, long for data that rarely changes.

## Both together, in code

The sketch below assumes `db` is your data access layer. The cache client is created on first use and then reused. A redis-py cluster client connects as soon as it is constructed, so building it at module level would let a cache outage stop the function from initializing.

```python
import json
import logging
import os

import redis

TTL_SECONDS = 300
CACHE_ERRORS = (redis.RedisError, redis.exceptions.RedisClusterException)
_cache = None


def get_cache():
    global _cache
    if _cache is None:  # stays None if connecting fails, so a later call retries
        _cache = redis.RedisCluster(
            host=os.environ["CACHE_ENDPOINT"], port=6379, ssl=True, decode_responses=True,
            socket_timeout=0.2, socket_connect_timeout=0.2,
        )
    return _cache


def key_for(customer_id):
    return f"customer:{customer_id}"


def normalize(record):
    # A hit returns dates and decimals as strings, so a miss must return the same.
    return json.loads(json.dumps(record, default=str))


def put_in_cache(customer_id, record):
    try:
        get_cache().set(key_for(customer_id), json.dumps(record), ex=TTL_SECONDS)
    except CACHE_ERRORS:
        logging.warning("cache write failed", exc_info=True)  # the database is the truth


def get_customer(customer_id):
    try:
        cached = get_cache().get(key_for(customer_id))
    except CACHE_ERRORS:
        cached = None  # an unreachable cache is just a miss
    if cached is not None:
        return json.loads(cached)
    record = db.fetch_customer(customer_id)
    if record is None:
        return None
    record = normalize(record)
    put_in_cache(customer_id, record)
    return record


def save_customer(customer_id, changes):
    # Commits and returns the stored row; raises if there is no such customer.
    record = normalize(db.update_customer(customer_id, changes))
    put_in_cache(customer_id, record)
    return record
```

Three design points are worth reading twice.

**The database is written first.** If that write fails, the function raises and the cache never holds a value that was not saved.

**A cache failure does not fail the request.** The cache is an optimization. The short timeout stops a sick cache from stalling every call, though your database must then absorb the extra reads.

**Stale values are still possible.** The two writes are separate operations. If the cache write fails, the previous entry remains. Two concurrent saves can reach the cache in the opposite order to the database. A reader that fetched the old row just before a save can store it just after. In each case the TTL is what ends the problem. If even a short window is unacceptable for a value, read that value from the database.

## How a stale value gets in

It is worth following one of those races, because a scenario that says "users sometimes see an old value for a few minutes" often describes it. A customer's address is A.

1. A reader misses in the cache and reads A from the database.
2. A writer saves address B in the database.
3. The writer stores B in the cache.
4. The reader, slightly delayed, now stores A in the cache.

The database says B and the cache says A, although every line of code did what it was asked. No later read corrects it, because reads are hits. The entry is replaced only by the next save or by expiry. With a five-minute TTL, the error lasts at most about five minutes from step 4; with no TTL, it can last indefinitely. This is the practical reason to put a TTL on every write, including writes made by a write-through path that seems to keep the cache current.

A TTL also has a price. Each expiry is another miss, so a very short TTL sends much of the traffic back to the database.

## Comparing the strategies

| Strategy | Strength | Weakness |
| --- | --- | --- |
| Lazy loading | Caches only what is read | Stale data, slow misses |
| Write-through | Refreshed on each write | Slower writes, unread data |
| Either, plus TTL | Bounds staleness and clutter | Periodic reloads |

## Other places to cache

Choose the cache that matches the data store and the layer:

- **DynamoDB** reads: **DAX** is a write-through cache that speaks the DynamoDB API, so the application does not manage population or invalidation itself. It gives eventually consistent data, with two traps: a write made directly to DynamoDB leaves the old item cached, and item writes, even through DAX, do not refresh cached `Query` or `Scan` results. Both last until expiry or eviction. DAX is taught in the DynamoDB topic.
- **Whole API responses**: API Gateway caching, taught in the API Gateway topic.
- **Relational read load**: an RDS read replica adds read capacity without cache logic, but every query still runs against a database. A cache avoids running it.

Read replicas exist inside ElastiCache too, to spread reads of the cache itself. That scales the cache; it does not change which strategy populates it.

## How the exam asks

- *"Only cache data that is requested"*: lazy loading.
- *"The cache must reflect updates as they happen"*: write-through.
- *"Stale data must not persist indefinitely"*, or *"memory fills with unused items"*: add a TTL.
- *"After adding a node, many requests return nothing from the cache"*: write-through alone; add lazy loading.

The traps:

- Believing a TTL guarantees current data.
- Using lazy loading alone and expecting database updates to appear.
- Using write-through alone and forgetting that new nodes start empty.
- Writing the cache before the database, which can leave an unsaved value visible.
- Letting a cache outage take the application down when the database could have answered.

## Recap

- Cache what is expensive, read often and tolerant of some staleness.
- Lazy loading fills on a miss; write-through fills on a write.
- TTL bounds staleness and clears unused entries, without guaranteeing freshness.
- Write the database first and treat cache errors as misses.
- Cache updates and database writes are not atomic together.

## Sources

- [Caching strategies](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html)
- [Common ElastiCache use cases](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/elasticache-use-cases.html)
- [In-memory acceleration with DAX](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.html)
- [DAX and DynamoDB consistency models](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.consistency.html)
- [Working with DB instance read replicas](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html)
