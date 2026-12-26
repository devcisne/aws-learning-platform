# Spec Delta

## MODIFIED Requirements

### Requirement: Exam blueprint
The repository SHALL contain a blueprint derived from the official DVA-C03 exam guide listing each domain (slug, title, weight percent), its task statements and their skills, together with the guide's URL and a content hash of each guide page it was derived from. The app SHALL take its domains, their weights and their order from this blueprint. The fetch command SHALL compare each guide page with its recorded hash.

#### Scenario: Seeding domains
- **WHEN** the app starts
- **THEN** every blueprint domain is available with the blueprint's title, weight, and order

#### Scenario: Weight changed in the blueprint
- **WHEN** a domain's weight is changed in the blueprint and the app restarts
- **THEN** new exam attempts use the new weight

#### Scenario: AWS changes a guide page
- **WHEN** the fetch runs and the text of one guide page differs from its recorded hash
- **THEN** that page is reported as changed by its URL, the blueprint is left as it is, and the command exits non-zero
