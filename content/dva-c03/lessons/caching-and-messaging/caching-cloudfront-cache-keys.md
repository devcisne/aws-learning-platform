## Why the cache key matters

A cache only helps when it can answer a request without asking the origin. Amazon CloudFront decides that with the **cache key**: the identifier of each object in the cache. A viewer request is a **cache hit** when it produces the same key as an earlier request, and the object for that key is still in the edge location and still valid. A hit is served from the edge, so the viewer waits less and the origin does less work. On a **miss**, CloudFront sends an **origin request**, returns the response to the viewer and stores it.

The share of requests served from the cache is the **cache hit ratio**. Most CloudFront tuning is about raising it without serving anyone the wrong response, and both halves of that goal are decided by what goes into the key.

## The default key

By default the key is made of the distribution's domain name and the URL path. Query strings, headers and cookies are left out. (`OPTIONS` requests are one refinement: their responses are cached separately from `GET` and `HEAD`.)

```text
GET /stories/story.html?ref=0123abc HTTP/1.1
Host: d111111abcdef8.cloudfront.net
User-Agent: Mozilla/5.0 ... Firefox/68.0
Cookie: session_id=01234abcd

GET /stories/story.html?ref=xyz987 HTTP/1.1
Host: d111111abcdef8.cloudfront.net
User-Agent: Mozilla/5.0 ... Chrome/83.0
Cookie: session_id=wxyz9876
```

The query string, browser and session cookie all differ, yet the second request is a hit, because none of them is part of the default key. That is ideal when the origin returns the same story to everyone, and a bug when it does not.

## The rule for what to add

Ask one question about each value in the request: **does the origin return a different response because of it?**

- **Yes, and it is not in the key.** CloudFront keeps one copy and serves it to everyone. If two responses differ only by a request header that is not in the key, a viewer can get the version produced for someone else.
- **No, and it is in the key.** CloudFront stores identical objects under different keys. Each new variation is a miss, so hits fall and origin load rises.

How many variations a value has matters as much as whether it changes the response. `User-Agent` has thousands of unique values, and a session or user cookie is unique per viewer. Putting either in the key can leave each copy with almost no hits. If such a value really does change the response, consider another design, or mark those objects as not cacheable.

## Cache policies

You control the key with a **cache policy** attached to a cache behavior (code on viewer requests, in CloudFront Functions or Lambda@Edge, can also modify it, for example to tidy up values). CloudFront has managed policies, and you can create your own. A policy holds a name, the TTL settings (the next lesson) and the cache key settings:

| Value | Choices |
| --- | --- |
| Headers | None, or a list you name |
| Cookies | None, all, a list, or all except a list |
| Query strings | None, all, a list, or all except a list |

There is also a compression setting, covered with expiration.

Headers cannot be set to "all" or given as a block list here. You name a header, cookie or query string by its **name** (`Accept-Language`), and CloudFront puts the name **and its value** in the key. In cookie names `*` is a wildcard, so `userid_*` covers `userid_1234`; for headers and query strings it is just a literal character.

Everything in the key is also **automatically sent to the origin**. That follows from the logic: if a value selects which object to cache, the origin must see it to build the right object.

## Origin request policies

The reverse does not hold. Sometimes the origin needs a value that does not change the response: a campaign code for analytics, or a header for telemetry. Adding it to the key would split the cache for nothing. An **origin request policy** sends values to the origin **without** putting them in the key.

- It can forward all viewer headers, all except some, or a list; and similarly for cookies and query strings.
- It works only alongside a cache policy on the same cache behavior.
- The origin receives the **union**: what the cache policy includes plus what the origin request policy adds. A value the cache policy includes is sent even if the origin request policy's block list names it.

So the design is: the cache policy holds the smallest set of values that changes the response, and the origin request policy holds everything else the origin wants to see.

```text
Sketch: a catalog page that varies by currency and logs a campaign code
  cache policy            query strings: currency
  origin request policy   query strings: campaign
  -> origin receives both; one cached copy per currency
```

One consequence: on a hit the origin is not contacted at all, so it sees `campaign` only on misses. To count every viewer request, turn on CloudFront access logging, which records the full URL including query strings.

## Query strings

Values are compared exactly, so differences that mean nothing to your application still split the cache:

- **Order.** `?color=red&size=large` and `?size=large&color=red` are two cached objects. Always emit parameters in the same order.
- **Case.** Both names and values are case sensitive: `color=red`, `color=Red` and `Color=red` are different.
- **Delimiter.** Separate parameters with `&`. With `;`, CloudFront reads the rest as part of one value.
- **Too many parameters.** A jacket picture that changes by color but not by size should cache on `color` only. Every extra parameter multiplies the number of copies.

If you restrict access with signed URLs, do not name your own parameters `Expires`, `Key-Pair-Id`, `Policy` or `Signature`: CloudFront removes those before forwarding.

## Headers

For headers, the **case of the name is ignored** but the **case of the value is not**: `Product:Acme` and `product:Acme` share a copy, while `Product:Acme` and `Product:acme` do not. The order of headers in the request does not matter.

Raw header values are often messy. `en-US,en`, `en,en-US` and `en-US` all mean English, but each becomes its own entry if `Accept-Language` is in the key. One way out is to put the language in the URL path (`/en-US/...`) instead.

For broad categories, use the headers **CloudFront generates** rather than the raw ones:

- `CloudFront-Is-Mobile-Viewer`, `-Tablet-`, `-Desktop-` and `-SmartTV-Viewer`, set to `true` or `false` from `User-Agent`;
- `CloudFront-Viewer-Country`, a two-letter code derived from the client's IP address;
- `CloudFront-Forwarded-Proto`, HTTP or HTTPS.

A handful of values replaces thousands. More than one device flag can be `true` (a tablet may also count as mobile). Include only the flags your origin uses.

**CORS** is a common case. If an S3 bucket or custom origin has CORS enabled, the `Origin` header (and whatever else the origin requires) must be forwarded through a cache policy. Otherwise the CORS settings are not respected.

## Cookies

Cookies are also ignored by default, and cookies you do not forward are removed before the request reaches the origin. If a behavior forwards no cookies at all, CloudFront also removes `Set-Cookie` from the responses, so the viewer never receives a cookie the origin tries to set. Cookie names and values are case sensitive.

Include only the cookies that change the response. Amazon S3 does not process cookies, so forwarding them to it only adds misses. A separate cache behavior for static files (for example `*.css`), with no cookies, keeps those files from being split per viewer.

There is a sharper risk. When cookies are forwarded, CloudFront **also caches the `Set-Cookie` headers** in the response and sends them to later viewers who hit that object. To receive cookies at the origin without that, have the origin return `Cache-Control: no-cache="Set-Cookie"`.

## How the exam asks

- *"Users see content in the wrong language, currency or variant."* A value that changes the response is missing from the cache key. Add it in the cache policy.
- *"The cache hit ratio dropped, and origin load rose."* Too much is in the key: all cookies, all query strings, `User-Agent`. Narrow the cache policy.
- *"The origin needs a value, but it must not reduce cache hits."* An origin request policy.
- *"Serve a different layout to mobile devices."* A CloudFront device-type header, not `User-Agent`.

Traps:

- Putting a value in an origin request policy and expecting separate cached versions. It never changes the key.
- Raising the TTL to fix a split cache. A longer lifetime does not merge two keys.
- Forwarding everything "to be safe". Each extra value can multiply the stored copies.
- Ignoring parameter order and case.

## Recap

- Default key: distribution domain plus URL path.
- Put in the key only what changes the response; watch the number of variations.
- Cache policy: in the key **and** sent to the origin. Origin request policy: sent to the origin only, and needs a cache policy.
- Query strings: order and case matter. Headers: value case matters, name case does not.
- Forwarded cookies bring cached `Set-Cookie` headers with them unless the origin prevents it.

## Sources

- [Understand the cache key](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/understanding-the-cache-key.html)
- [Understand cache policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cache-key-understand-cache-policy.html)
- [Understand origin request policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-request-understand-origin-request-policy.html)
- [How origin request policies and cache policies work together](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/understanding-how-origin-request-policies-and-cache-policies-work-together.html)
- [Increase the cache hit ratio](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cache-hit-ratio.html)
- [Cache content based on request headers](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/header-caching.html)
- [Caching and query string parameters](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/QueryStringParameters.html)
- [Cache content based on cookies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Cookies.html)
