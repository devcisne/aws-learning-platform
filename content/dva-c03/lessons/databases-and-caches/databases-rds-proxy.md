## The connection problem

Every database connection costs the database memory and CPU: a network connection, a TLS handshake, authentication, then memory to keep it open. A server application usually keeps a small pool and reuses it. Lambda behaves differently. Each execution environment holds its own connections, and environments multiply as traffic rises, so a burst can open hundreds of short-lived connections. The database may answer with "too many connections", or run short of memory on a small instance class.

**Amazon RDS Proxy** sits between the application and the database and keeps a **connection pool**. Clients connect to the proxy; the proxy holds a smaller number of long-lived connections to the database and shares them.

It helps most with:

- Lambda functions and other callers that open and close connections frequently.
- Applications with no connection pooling of their own.
- Applications that keep many mostly idle connections open.
- Small instance classes that struggle with connection overhead.

RDS Proxy works with the MariaDB, MySQL, PostgreSQL and SQL Server engine families, subject to version and Region support. Most applications need no code change beyond connecting to the **proxy endpoint** instead of the database endpoint. It is charged by the hour, based on the size of the database instance.

## Multiplexing and load

By default the proxy reuses a database connection **after each transaction**. This is called **multiplexing**. All statements of one transaction use the same database connection; when the transaction ends, another client can borrow it. SQL Server is a large exception, described under pinning below.

That has a practical consequence. With MySQL, if `autocommit` is off, your first statement opens a transaction, and the connection is not reused until you commit or roll back. Code that leaves transactions open defeats the pool.

When no database connection is free, the proxy **queues or throttles** requests. Latency rises, but the database is not overwhelmed. Past the limits you configure, the proxy rejects connections, which is called shedding load. A proxy protects the database; it does not make it able to run more queries at once.

## Failover

When the database fails over, a direct client has to notice, resolve DNS again and reconnect. With the proxy, clients keep connecting to the same proxy, which routes to the new writer. It bypasses DNS caching, which for Multi-AZ DB instances can cut failover time by up to 66%, and it holds idle client connections open.

It does not make failover invisible. Connections **in the middle of a transaction or statement are canceled**, and while no writer is available, requests queue. Your code still needs error handling and a safe way to retry.

## Authentication and network

A proxy can be reached in three ways:

| Client to proxy | Proxy to database |
| --- | --- |
| Database user and password | Database credentials |
| IAM (standard) | Credentials from Secrets Manager |
| IAM (end to end) | IAM |

With **standard IAM authentication**, the application presents an IAM token and the proxy fetches the database password from **Secrets Manager**, so no password lives in the application. With **end-to-end IAM authentication**, no secret is needed: the proxy's IAM role must be allowed `rds-db:connect`, and the database user must be set up with the engine's IAM authentication plugin. SQL Server does not support the end-to-end form.

For IAM authentication, use TLS, and grant the caller `rds-db:connect` on a resource ARN that names the **proxy** (its ID begins with `prx-`), not the database instance:

```json
{
  "Effect": "Allow",
  "Action": "rds-db:connect",
  "Resource": "arn:aws:rds-db:us-east-2:111122223333:dbuser:prx-ABCDEFGHIJKL01234/app_user"
}
```

The proxy must be in the **same VPC** as the database and is never publicly accessible. A Lambda function has to be attached to that VPC, as described in "Permissions and VPC access" in the Lambda functions topic. A proxy targets one DB instance or cluster. For instances in a replication setup you can associate it only with the writer, not with a read replica. For DB clusters you can create additional read-only endpoints.

## A function that survives retries

The function below places an order in MySQL through a proxy. It is safe when two buyers compete for the last item and when the same order is submitted twice, for example on a retry after a failover.

```python
import os
import ssl

import boto3
import pymysql

HOST = os.environ["PROXY_ENDPOINT"]
USER = os.environ["DB_USER"]
rds = boto3.client("rds")
tls = ssl.create_default_context()


def handler(event, context):
    token = rds.generate_db_auth_token(DBHostname=HOST, Port=3306, DBUsername=USER)
    conn = pymysql.connect(
        host=HOST, port=3306, user=USER, password=token,
        database=os.environ["DB_NAME"], ssl=tls, connect_timeout=5,
    )
    try:
        with conn.cursor() as cur:
            # order_id is the primary key, so a repeat fails here before stock changes.
            try:
                cur.execute(
                    "INSERT INTO orders (order_id, sku, qty) VALUES (%s, %s, %s)",
                    (event["orderId"], event["sku"], event["qty"]),
                )
            except pymysql.err.IntegrityError as error:
                if error.args[0] != 1062:  # anything but a duplicate key
                    raise
                return {"status": "already placed"}
            # Check and decrement in one statement, so concurrent buyers cannot oversell.
            taken = cur.execute(
                "UPDATE stock SET qty = qty - %s WHERE sku = %s AND qty >= %s",
                (event["qty"], event["sku"], event["qty"]),
            )
            if taken == 0:
                conn.rollback()
                return {"status": "out of stock"}
        conn.commit()
        return {"status": "placed"}
    finally:
        conn.close()  # an uncommitted transaction is discarded
```

The example assumes `qty` in the event has already been validated as a positive integer. Closing the client connection does not close the proxy's pooled database connections, so opening one per invocation is affordable.

The unique order ID is what makes a retry safe. If the connection drops during `commit`, the caller cannot know whether it succeeded, and simply sends the same order ID again.

## Pinning

Sometimes the proxy cannot safely hand a connection to another client, because your session has changed its state. It then **pins** the session: that client keeps the same database connection until it disconnects, and no one else can use it. Heavy pinning brings back the connection shortage you bought the proxy to solve.

Common causes:

- `SET` statements that change session variables (MySQL and MariaDB track some of them, which therefore do not pin).
- Prepared statements and temporary tables.
- Explicit locks, such as `LOCK TABLES` or PostgreSQL advisory locks at session level.
- Any statement larger than 16 KB.

SQL Server pins in more cases. **Creating a transaction** or a cursor pins the session, as do temporary tables, prepared statements, multiple active result sets (MARS) and distributed transaction coordinator (DTC) communication. So code that uses explicit transactions gets far less reuse on SQL Server. The proxy tracks some SQL Server `SET` statements, such as `SET TRANSACTION ISOLATION LEVEL`, while many others pin.

To reduce it, remove unnecessary session changes. If every connection needs the same settings, move them into the proxy's **initialization query**. For MySQL-family databases you can also set **session pinning filters**, if you know it is safe. In PostgreSQL, `SET LOCAL` inside an explicit transaction does not pin. The CloudWatch metric `DatabaseConnectionsCurrentlySessionPinned` shows how often it happens.

## How the exam asks

- *"Lambda functions exhaust database connections; change as little code as possible"*: RDS Proxy.
- *"Shorten application downtime during failover"*: RDS Proxy in front of a Multi-AZ database.
- *"Stop storing the database password in the function"*: IAM authentication to the proxy.
- *"Connections are still exhausted with a proxy"*: look for pinning or transactions left open.

The traps:

- Expecting a proxy to reduce query load. That needs a replica or a cache.
- Raising Lambda concurrency or memory to fix connection errors.
- Connecting from outside the VPC, or still using the database endpoint.
- Writing the IAM policy with the database instance's ID instead of the proxy's.
- Assuming failover needs no retry logic.

## Recap

- The proxy pools and multiplexes connections per transaction.
- It queues or rejects excess load and softens failover, but in-flight transactions still fail.
- IAM authentication removes passwords from application code.
- Same VPC, not public; writer only for replicated instances.
- Session state causes pinning.

## Sources

- [Amazon RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.html)
- [Planning where to use RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy-planning.html)
- [RDS Proxy concepts and terminology](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.howitworks.html)
- [Connecting to a database through RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy-connecting.html)
- [Avoiding pinning an RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy-pinning.html)
- [Using AWS Lambda with Amazon RDS](https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html)
- [Select a database service for your Lambda-based applications](https://docs.aws.amazon.com/lambda/latest/dg/ddb-rds-database-decision.html)
