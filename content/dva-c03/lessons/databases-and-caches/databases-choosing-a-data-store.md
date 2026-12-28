## Start from the access pattern

A database choice is mostly a statement about how the data will be read and written. Before looking at services, answer four questions:

- Do you know the queries in advance, or will people ask new ones later?
- Does a query need to combine several kinds of record (a join)?
- Is this the authoritative copy of the data, or a faster copy of something stored elsewhere?
- How does the traffic behave: steady, spiky, or unknown?

The exam gives these answers inside a scenario. A requirement for joins, a need to answer in microseconds or a search box over product descriptions each points to a different store. Real applications often use two or three together, each for the job it is good at.

| Need | Store |
| --- | --- |
| Relational data, SQL, joins | Amazon RDS or Aurora |
| Key-based access at any scale | DynamoDB |
| Very fast copies of hot data | ElastiCache |
| Search and analytics over text or logs | OpenSearch Service |

## Relational databases: Amazon RDS

**Amazon RDS** runs a relational engine for you: Db2, MariaDB, Microsoft SQL Server, MySQL, Oracle Database or PostgreSQL. It takes care of backups, software patching, failure detection and recovery, work you would do yourself if you installed a database on EC2. You still own what runs inside it: the schema and, in particular, query tuning, because query performance depends on your data and query patterns.

Choose a relational database when the data is normalized into related tables and you need **joins, subqueries, aggregations or complex transactions**, or when queries are not known yet. Reporting and analysis that asks new questions each week fits SQL, and so does an existing application already written for a relational engine. That last case matters: moving such an application to DynamoDB means redesigning its data model, while moving it to RDS keeps the engine it was written for.

The cost of that flexibility is how it scales. You choose a **DB instance class**, which fixes the compute and memory, and you pay for the instance while it runs, whether or not anyone is querying it. To grow, you change the class or add read replicas. Applications also hold database **connections**, which are a limited resource, and this is a particular problem for Lambda. Two later lessons cover replicas and RDS Proxy.

## Aurora

**Amazon Aurora** is a relational database documented separately from the other RDS engines, with its own user guide. Lambda can connect to Aurora clusters that use the MySQL or PostgreSQL engines. Do not confuse it with an RDS **Multi-AZ DB cluster**, which is a different deployment option despite the similar name.

This topic's sources do not include the Aurora user guide, so nothing further about Aurora's own features is taught here. Treat it as a relational choice, and read the Aurora documentation before relying on any specific behavior.

## DynamoDB

**DynamoDB** is a serverless NoSQL database with single-digit millisecond performance at any scale. There are no servers, versions or maintenance windows to manage, and on-demand capacity means you pay per request and nothing for throughput while the table is idle. It is reached over an HTTP API with AWS credentials, so there are no database connections to open, pool or exhaust. That is why it pairs so naturally with Lambda.

The trade-off is query flexibility. DynamoDB has **no JOIN operator**. You design keys and indexes around the questions the application will ask, often storing data denormalized so one request returns what a screen needs. A question you did not design for may require reading the whole table. It does support strongly consistent reads and ACID transactions, so "needs transactions" alone does not rule it out. Its transactions do have limitations, though: for complex transactions or strong consistency across many records, AWS says a relational database might be more suitable. Keys, indexes and capacity are taught in the DynamoDB topic.

A shopping cart, a user's session history, game state and player data are typical fits: each request knows its key, and traffic can grow enormously without the query changing.

Compare the two on operations as well:

| Question | DynamoDB | Amazon RDS |
| --- | --- | --- |
| Joins | In your code | In SQL |
| Capacity | Scales with traffic | Set by instance class |
| Idle cost | No throughput charge with on-demand | Instance charged |
| From Lambda | HTTP requests | Connections to manage |

## ElastiCache

**Amazon ElastiCache** is a managed in-memory key-value store using Valkey, Memcached or Redis OSS. Reads take under a millisecond, far less than querying a database. Its main role is to hold **copies** of data that is read often and changes seldom: an expensive join result, a profile, a catalog page. It also suits data that needs in-memory data structures, such as a game leaderboard kept in a sorted set.

A cache in front of a database does not replace it. Cached data should be treated as potentially stale, and your code has to decide what happens on a miss. (ElastiCache also offers a durability option for some Valkey clusters, covered in the last lesson.) For caching DynamoDB reads specifically, **DynamoDB Accelerator (DAX)** is API-compatible with DynamoDB, so it needs far less code change than managing a separate cache. DAX is taught in the DynamoDB topic.

## OpenSearch Service

**Amazon OpenSearch Service** is a managed search and analytics engine, used for work such as log analytics, real-time application monitoring and clickstream analysis, and for adding advanced search to application data. You create a **domain**, which is a cluster whose instance types, counts and storage you specify.

It is usually not where the application writes first. Data is loaded into it from somewhere else, such as DynamoDB, S3 or Kinesis, so that it can be searched. For DynamoDB there is a ready-made path, which AWS calls a **zero-ETL integration**: an **Amazon OpenSearch Ingestion** pipeline with a DynamoDB source.

1. It exports the table to S3 to load an initial snapshot. This needs **point-in-time recovery** turned on.
2. It then follows changes through **DynamoDB Streams**, in near real time. Enable the stream with the new and old images.

No synchronization code is needed, and the pipeline does not consume the table's read or write capacity. The pipeline supports a dead-letter queue for events that fail permanently and resumes after interruptions, though an interruption longer than 24 hours can lose updates and require a fresh index build.

Because the search index is fed after the write, it lags the table slightly. Read authoritative values, such as a stock count at checkout, from the database.

## How the exam asks

- *"Complex queries with joins across several tables"* or *"ad hoc reporting"*: a relational database.
- *"Key-value lookups, unpredictable traffic, least operational overhead"*: DynamoDB.
- *"Reduce repeated expensive queries"* or *"sub-millisecond reads"*: a cache.
- *"Microsecond reads from DynamoDB"*: DAX, if eventually consistent data is acceptable.
- *"Users must search product descriptions"* or *"explore application logs"*: OpenSearch Service.
- *"Existing MySQL application, less administration"*: RDS with the same engine.

The traps:

- Picking DynamoDB for data whose questions are not known yet.
- Treating a DynamoDB secondary index or a filtered scan as a search engine. An index lets you query by another key; it does not add text search.
- Using a cache as the only copy of data that must not be lost, without the durability settings for it.
- Writing custom stream-processing code to feed OpenSearch when the requirement is no code and an ingestion pipeline does it.
- Running your own database on EC2 when the stem asks for the least operational overhead.

## Recap

- Choose by access pattern: joins and new questions favor SQL; known key lookups at scale favor DynamoDB.
- RDS manages the engine; you manage schema, queries, instance size and connections.
- ElastiCache holds fast, possibly stale copies; DAX is the DynamoDB-specific cache.
- OpenSearch searches and analyzes data loaded from elsewhere; DynamoDB can feed it without code.

## Sources

- [What is Amazon Relational Database Service (Amazon RDS)?](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Welcome.html)
- [Multi-AZ DB cluster deployments](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/multi-az-db-clusters-concepts.html)
- [Using AWS Lambda with Amazon RDS](https://docs.aws.amazon.com/lambda/latest/dg/services-rds.html)
- [Select a database service for your Lambda-based applications](https://docs.aws.amazon.com/lambda/latest/dg/ddb-rds-database-decision.html)
- [What is Amazon DynamoDB?](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Introduction.html)
- [Choosing between relational (SQL) and NoSQL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/SQLtoNoSQL.WhyDynamoDB.html)
- [In-memory acceleration with DAX](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.html)
- [What is Amazon ElastiCache?](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html)
- [Common ElastiCache use cases](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/elasticache-use-cases.html)
- [What is Amazon OpenSearch Service?](https://docs.aws.amazon.com/opensearch-service/latest/developerguide/what-is.html)
- [DynamoDB zero-ETL integration with Amazon OpenSearch Service](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/OpenSearchIngestionForDynamoDB.html)
