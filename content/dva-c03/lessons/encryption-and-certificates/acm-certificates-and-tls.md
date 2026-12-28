## What a certificate is for

**TLS** encrypts data in transit. For a client to trust the server it connects to, the server presents an X.509 **certificate** for its domain name, issued by a certificate authority the client already trusts, and holds the matching private key.

**AWS Certificate Manager (ACM)** creates, stores and renews SSL/TLS certificates and keys. It gives you two kinds: **public** certificates, trusted by browsers, and **private** certificates, signed by a certificate authority that you run in **AWS Private CA**. Public certificates from ACM carry no extra charge; you pay for the resources that serve your application.

You can also **import** a certificate that you got elsewhere, for instance from a third-party authority or because you have requirements that ACM certificates do not meet. Imported certificates work with the same services, with one important difference covered below.

## Where ACM certificates go

ACM deploys certificates to **integrated services**. The ones that matter most for a developer are:

- **Elastic Load Balancing**: the certificate is installed on the load balancer, which serves HTTPS to clients.
- **Amazon CloudFront**: on the distribution, serving viewers from edge locations.
- **Amazon API Gateway**: for a custom domain name.
- **Elastic Beanstalk**, through its load balancer, and **Amplify**, which issues one when you connect a custom domain.

Terminating TLS at one of these means you do not copy private keys onto servers. An ordinary EC2 instance is **not** in that list: associating an ACM-managed certificate directly with an instance requires Nitro Enclaves. For servers you run yourself, AWS points to the **ACME** protocol, or to certificates **exported** from ACM, which is possible for public certificates issued as exportable and for Private CA certificates.

## Regions

ACM certificates are **Regional** and cannot be copied between Regions. To serve the same domain from load balancers in two Regions, request or import a certificate in each.

The exception to remember is CloudFront: its certificate must be requested or imported in **US East (N. Virginia)**, `us-east-1`. From there it is distributed to the distribution's edge locations. A certificate requested in the Region where your application runs does not satisfy CloudFront, even if your origin is there.

## Names on a certificate

A certificate has at least one fully qualified domain name and can list more, such as `example.com` and `www.example.net`.

A **wildcard** such as `*.example.com` covers `www.example.com` and `images.example.com`, but only one level:

- `test.login.example.com` is **not** covered;
- the bare domain `example.com` is **not** covered.

To cover the bare domain and its subdomains, request both `example.com` and `*.example.com` on one certificate.

```bash
aws acm request-certificate --region us-east-1 \
  --domain-name example.com \
  --subject-alternative-names "*.example.com" \
  --validation-method DNS
```

For key algorithms, ACM can request RSA 2048 and ECDSA P-256 and P-384 certificates; other sizes are for imports. ECDSA keys are smaller and cheaper to compute with, but not every client supports them, and each integrated service accepts only certain algorithms.

## Proving you own the domain

Public certificates are **domain validated**: before issuing, ACM needs proof that you control every name on the request. The usual methods are DNS and email.

With **DNS validation**, ACM gives you one or more **CNAME records** to add to your domain's DNS. The request stays in *Pending validation* until ACM sees them. A bare domain and its wildcard share the same record. If Route 53 hosts your DNS, the console can create the records for you.

```bash
aws acm describe-certificate --region us-east-1 \
  --certificate-arn "$CERT_ARN" \
  --query "Certificate.DomainValidationOptions[].ResourceRecord"
```

This sketch reads the records to publish; a script doing this right after the request may need to retry until they appear.

If ACM cannot validate within 72 hours, the request times out and you must make a new one.

**Email validation** is for when you cannot edit the domain's DNS. ACM also has an HTTP validation method, available only through CloudFront distribution tenants, which does not support wildcards.

## Renewal

ACM public certificates are valid for 198 days, so renewal is a recurring job. **Managed renewal** does it for you, keeping the same certificate ARN so that nothing that refers to it has to change.

With DNS validation, ACM renews automatically as long as the certificate is **in use** and the **CNAME record is still in place**. Add the record once and leave it. Removing the record, or removing the certificate from its service, stops renewal. With email validation you get notices as expiry approaches and have to act. HTTP validation, used with CloudFront distribution tenants, also renews automatically.

| Certificate | Renewed by ACM |
| --- | --- |
| In use by a service, or exported | Eligible |
| Private, issued through AWS Private CA `IssueCertificate` | No |
| Imported | No |
| Already expired | No |

**Imported certificates are your responsibility.** Get a new one from the issuer and **reimport** it into the existing ACM certificate, which keeps the ARN and the service associations. Watch expiry, for example with EventBridge events. Each Region holds its own copy, so each must be renewed.

## A worked case

Suppose a company serves `example.com` and `www.example.com` through CloudFront, and its API through a load balancer in Frankfurt. It needs two certificate requests, not one. The CloudFront certificate is requested in `us-east-1`. The load balancer's certificate is requested in Frankfurt, even if it carries a name under the same domain.

With DNS validation, the CNAME for a given name works in any Region, so once it is published it can serve certificates for that name in both places. Each certificate is still renewed on its own, and each stays eligible only while something uses it. Replacing one with a certificate bought elsewhere and imported would silently turn a self-renewing setup into one that somebody has to watch.

## TLS beyond the certificate

A certificate is one part of encryption in transit. The other is making sure clients actually use TLS, and an acceptable version of it. Each service has its own control. S3, for example, accepts plain HTTP unless a policy denies it, as the previous lesson showed. KMS returns data keys and decrypted data to you over your TLS connection to it.

Neither TLS nor at-rest encryption replaces the other. TLS protects bytes on the network; once they arrive, at-rest encryption protects what is stored.

## How the exam asks about this

The stem is usually a custom domain that must serve HTTPS with as little operational work as possible.

- *CloudFront custom domain and the certificate does not appear.* It is not in `us-east-1`.
- *Load balancers in several Regions.* One certificate per Region.
- *Automatic renewal with no manual steps.* ACM-issued, DNS validation, CNAME left in place. Importing is the trap.
- *A third-party certificate is about to expire.* Reimport the new one; ACM will not renew it.
- *`*.example.com` fails for `example.com` or `a.b.example.com`.* Wildcards cover one level and not the apex.
- *HTTPS on an EC2 web server with an ACM certificate.* The simple answer is to terminate TLS on a load balancer in front of it.
- *Certificates from a private authority that the company controls.* AWS Private CA, not a public certificate.
- *Trap: encrypt in transit with a KMS key.* Certificates and TLS do that job; a KMS key is for encrypting data.

## Recap

- ACM issues, stores and renews certificates and attaches them to integrated services.
- Regional, with `us-east-1` required for CloudFront.
- A wildcard covers one level and not the bare domain.
- DNS validation plus an in-use certificate renews itself; keep the CNAME.
- Imported certificates never renew automatically.

## Sources

- [What is AWS Certificate Manager?](https://docs.aws.amazon.com/acm/latest/userguide/acm-overview.html)
- [Public certificate characteristics and limitations](https://docs.aws.amazon.com/acm/latest/userguide/acm-certificate-characteristics.html)
- [DNS validation](https://docs.aws.amazon.com/acm/latest/userguide/dns-validation.html)
- [Managed certificate renewal](https://docs.aws.amazon.com/acm/latest/userguide/managed-renewal.html)
- [Managed automation with integrated services](https://docs.aws.amazon.com/acm/latest/userguide/acm-services.html)
- [Import certificates into ACM](https://docs.aws.amazon.com/acm/latest/userguide/import-certificate.html)
- [Protecting data in transit with encryption](https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingEncryptionInTransit.html)
