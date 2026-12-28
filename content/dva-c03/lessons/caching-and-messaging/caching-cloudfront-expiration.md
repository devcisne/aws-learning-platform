## Freshness against load

The cache key decides *which* copy a request gets. Expiration decides *how long* that copy is used before CloudFront goes back to the origin. A long lifetime means more hits, lower latency and less origin load. A short one means viewers see changes sooner. There is no free setting: you pick how stale each kind of content may be.

When a file expires, nothing happens until the next request for it. CloudFront then asks the origin whether its copy is still current. The origin answers `304 Not Modified` if it is, or `200 OK` with the new version if not. A file that is rarely requested can also be **evicted** before it expires, to make room for popular ones, so a TTL is how long an object *may* stay, not a promise that it will.

## Who sets the lifetime

Two parties have a say. The **origin** sends headers, and the **cache policy** sets three limits:

| Setting | What it does |
| --- | --- |
| Minimum TTL | A floor on how long CloudFront keeps the object |
| Maximum TTL | A ceiling; applies when the origin sends caching headers |
| Default TTL | Used when the origin sends no `Cache-Control` or `Expires`; a larger minimum TTL wins |

The origin's headers are:

- `Cache-Control: max-age=N`: the lifetime in seconds, for CloudFront and for browsers.
- `Cache-Control: s-maxage=N`: used with `max-age` to give CloudFront a different lifetime from the browser. CloudFront follows `s-maxage`, browsers follow `max-age`.
- `Expires`: an absolute date. AWS recommends `max-age` instead, and when both are present CloudFront uses `max-age`.

CloudFront takes the origin's value and keeps it within the minimum and maximum. So with a minimum of 60 and a maximum of 3600, `max-age=10` is kept 60 seconds and `max-age=86400` is kept 3600.

For objects that change on different schedules, set the header per object at the origin and let the TTL settings act as guard rails. For S3 objects, you add `Cache-Control` in the object's metadata. From your own code, it is a response header:

```python
# Browsers keep the page 60 s; CloudFront keeps it 1 h (within the policy's limits).
headers = {"Cache-Control": "max-age=60, s-maxage=3600"}
```

Setting all three TTLs to 0 turns caching off. If you use no cache policy at all, the default TTL is 24 hours.

### The minimum TTL override

With a minimum TTL of 0, CloudFront respects `no-cache`, `no-store` and `private` from the origin. With a minimum **above 0**, it caches for that minimum **even though the origin said not to**. Browsers still obey the headers. This is the usual explanation for "the origin says `no-store`, yet CloudFront serves the old response". Lower the minimum to 0 for that behavior.

The same situation has a second effect: if the origin is unreachable and the minimum or maximum TTL is above 0, CloudFront serves the object it fetched earlier. Add `stale-if-error=0` if an error is better than old content.

## Viewers cannot force a refresh

CloudFront ignores `Cache-Control` and `Pragma` in a viewer's `GET` request. A browser hard reload does not push the request through to the origin.

Changing TTL settings or headers also does not reach back into the cache. The lifetime is computed when the object is stored, so objects already cached keep their old one.

## Serving stale content on purpose

Two `Cache-Control` directives let CloudFront use an expired copy for a while.

```text
Cache-Control: max-age=3600, stale-while-revalidate=600, stale-if-error=86400
```

- **`max-age=3600`**: the object is fresh for one hour.
- **`stale-while-revalidate=600`**: for up to 10 minutes afterwards, CloudFront answers at once with the old copy and fetches a new one in the background. Viewers do not wait for the origin.
- **`stale-if-error=86400`**: if the origin is unreachable or returns a 5xx error, CloudFront keeps serving the old copy for up to 24 hours.

Serving an old copy during errors does not require the directive. Without `stale-if-error` or custom error responses, CloudFront returns the stale object if the edge cache still has it, and otherwise passes the error on. The directive sets how long stale content may be used, and `stale-if-error=0` asks for the error instead.

For each directive, the limit is the smaller of its value and the maximum TTL. Use them where the latest version is nice to have but not essential. For content that hardly ever changes, a long lifetime is simpler than revalidating.

### Errors are cached too

CloudFront also caches error responses such as `404 Not Found` for a time, which you can control, before it asks the origin again. So a file that was requested before it was uploaded can keep returning the error for a while. You can also configure **custom error responses**; with `stale-if-error`, CloudFront tries the stale content first and uses the custom response if none is available.

## Removing content early

Sometimes you cannot wait for expiry. There are two tools.

**Invalidation** removes files from the edge caches; the next request fetches them from the origin. **Versioned file names** (`app.v2.js`, referenced by the new page) make the new version a different object with a different URL.

| | Invalidation | Versioned names |
| --- | --- | --- |
| Copies in browsers or proxies | Stay until they expire | Bypassed by the new name |
| Cost | Invalidation can be charged | No invalidation charge |
| Roll forward and back | Harder | Simple: reference another name |

For files you update often, AWS recommends versioning. It also makes CloudFront access logs show which version was requested. Invalidation removes something that is already cached.

## Raising the hit ratio

Beyond a small cache key, these help.

**Use the longest practical `max-age`.** Every expiry is another trip to the origin.

**Origin Shield** adds one more caching layer in front of the origin. All other CloudFront caches fetch through it, so an object can be retrieved from the origin with a single request, not one from each caching location.

**Separate cache behaviors** for static and dynamic paths let static files ignore the cookies and query strings that the dynamic pages need.

**Use the compression settings.** Browsers send many spellings of `Accept-Encoding`. When Gzip and Brotli caching are enabled in the cache policy, CloudFront **normalizes** the header (to `br,gzip`, `br` or `gzip`, or drops it from the key if the viewer supports neither), so variations no longer split the cache. CloudFront then also sends it to the origin itself, and adding it to an origin request policy has no effect. If your origin does not return compressed objects and CloudFront compression is not configured, leave these settings off, because they can lower the hit ratio. In that case you can also have CloudFront remove the header, by adding a custom origin header named `Accept-Encoding` with a blank value. That applies to **all content** the distribution serves from that origin, not to one path.

## Where this fits

CloudFront caches whole HTTP responses near viewers. Other caches sit closer to the data: the API Gateway stage cache for REST API responses and DynamoDB Accelerator for table reads, each taught in its own topic, and Amazon ElastiCache for anything your application chooses to store, in the next lesson. Restricting *who* may fetch cached content with signed URLs and cookies also belongs to another topic.

## How the exam asks

- *"An updated file must be visible now."* Invalidate it. *"Frequent releases, lowest cost, no old copies in browsers."* Version the file names.
- *"Keep it an hour at the edge but a minute in the browser."* `s-maxage` with `max-age`.
- *"The origin sends `no-store`, but content is still cached."* The minimum TTL is above 0.
- *"Keep serving pages for up to a day while the origin is failing."* `stale-if-error`. *"No one should wait for the refresh."* `stale-while-revalidate`.
- *"Reduce the number of requests that reach the origin from many locations."* Longer TTLs, a smaller key, and Origin Shield.

Traps:

- Expecting the default TTL to apply when the origin already sends `max-age`. The header wins, within the limits.
- Shortening the TTL to clear an object that is already cached. Its lifetime was fixed when it was stored.
- Expecting invalidation to clear browser caches.
- Believing a stale directive can outlast the maximum TTL.

## Recap

- TTL trades freshness for hits; expired objects are revalidated on the next request.
- Origin headers are clamped by minimum and maximum TTL; default TTL covers missing headers.
- A minimum TTL above 0 overrides `no-cache`, `no-store` and `private`.
- `stale-while-revalidate` hides the refresh; `stale-if-error` sets how long to ride out origin errors.
- Version names for frequent updates; invalidate for urgent removal.

## Sources

- [Manage how long content stays in the cache](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Expiration.html)
- [Understand cache policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cache-key-understand-cache-policy.html)
- [Invalidate files to remove content](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Invalidation.html)
- [Increase the cache hit ratio](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cache-hit-ratio.html)
