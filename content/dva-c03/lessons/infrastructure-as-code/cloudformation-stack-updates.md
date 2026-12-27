## Updating a stack

To change resources, you change the template or the parameter values and **update the stack**. You do not create a new one. CloudFormation compares what you submit with the stack's current template and touches only what differs. Resources that have not changed keep running.

That comparison is the reason to make every change through the template. The stack is CloudFormation's record of what should exist, and the next update starts from that record, not from whatever someone clicked in a console.

## What an update does to a resource

How disruptive a change is depends on *which property of which resource type* you change. The resource reference lists this per property.

| Update behavior | Effect | Physical ID |
|---|---|---|
| No interruption | Changed while it keeps working | Same |
| Some interruption | Changed with a pause or restart | Same |
| Replacement | A new resource is created | New |

**Replacement** is the one to watch. CloudFormation usually creates the new resource first, repoints the resources that depend on it, and then deletes the old one. For a queue or a role that may be harmless. For a database it means the new instance does not contain the old data: you would need a snapshot and a restore. Changing the `Port` of an RDS DB instance, something that looks like a small setting, replaces the instance. So does renaming it.

## Change sets: preview before you act

A **change set** is the list of what an update would do. Creating it changes nothing. It shows which resources will be added, modified or deleted, whether a modification replaces the resource, and a before and after view of changed properties. Nothing happens until you **execute** it.

```bash
# Preview: nothing in the stack changes
aws cloudformation create-change-set --stack-name orders \
  --change-set-name add-index --template-body file://template.yaml

aws cloudformation describe-change-set --stack-name orders \
  --change-set-name add-index

# Apply exactly what was reviewed
aws cloudformation execute-change-set --stack-name orders \
  --change-set-name add-index
```

You can create several change sets to compare options. After one is executed, CloudFormation removes all change sets of that stack, because they were calculated against the old state. You can also delete a change set so that nobody executes it.

A change set is a preview, **not a guarantee**. Creating one runs checks that catch common causes of failure, but problems that only appear at run time, such as a service's own constraint or insufficient permissions, can still make execution fail. When the template uses a transform, the change set contains the processed result, so you review what will really be deployed.

### Reading a change set

Suppose a change set for an `orders` stack shows three entries: a function to be **modified** without replacement, a queue to be **added**, and a database to be **modified with replacement**. The first two are routine. The third is the finding: the entry says "modify", yet the result is a new database without the old data. Read the replacement column, not only the action. The answer may be to change the template so that the property stays as it was, or to plan the data migration before executing.

A change set can come from a new template, from new parameter values, or both. Changing only a parameter can still replace resources, because the properties that use it change. Some edits are not an update by themselves. You cannot update only the conditions, or only mapping values that the stack is not currently using: the change also has to add, modify or delete a resource.

## Stack policies: protecting resources from updates

By default anyone who may update a stack may update every resource in it. A **stack policy** is a JSON document attached to the stack that says which update actions are allowed on which resources. The actions are `Update:Modify` (no or some interruption), `Update:Replace`, `Update:Delete` (removing the resource from the template) and `Update:*`.

Once a policy is set, **everything is denied unless allowed**. So the usual shape is an `Allow` for everything plus a `Deny` for what matters. A `Deny` always wins.

```json
{
  "Statement": [
    { "Effect": "Allow", "Action": "Update:*",
      "Principal": "*", "Resource": "*" },
    { "Effect": "Deny", "Action": ["Update:Replace", "Update:Delete"],
      "Principal": "*", "Resource": "LogicalResourceId/OrdersTable" }
  ]
}
```

This lets `OrdersTable` be modified in place but never replaced or removed by an update. Details that scenarios use:

- The policy applies to everyone who updates the stack. `Principal` must be `*`; you cannot give different users different policies.
- It applies **only during stack updates**. It does not stop someone from deleting the table in the DynamoDB console. That is the job of IAM.
- To make a protected change on purpose, supply a temporary override policy with that one update (`--stack-policy-during-update-body`). The stored policy is unchanged. This needs the `cloudformation:SetStackPolicy` permission.
- CloudFormation also updates resources that depend on a changed one, for example because they reference it. If the policy covers them, it must allow that update too.
- A `Condition` on `ResourceType` protects every resource of a type, such as all RDS DB instances, without listing logical IDs.
- A policy cannot be removed once set, only rewritten to allow everything.
- Protect with an explicit `Deny`. An `Allow` with `NotResource` that leaves the resource out does not reliably protect it.

## Drift: changes made behind CloudFormation's back

Someone raises a timeout in the console during an incident. The template now disagrees with reality. This is **drift**, and it can make later updates or deletions harder.

**Drift detection** compares the actual property values of a stack's resources with the values the template and parameters ask for. Each resource is reported as `IN_SYNC`, `MODIFIED`, `DELETED` or `NOT_CHECKED`, the last for those not compared. The stack is `DRIFTED` if any resource is.

Its limits matter:

- It reports. Running it changes nothing. To get back in line you correct the resource or the template.
- Only properties you set explicitly, in the template or through parameters, are checked. A default that someone changed goes unnoticed, so set the property if you want it watched.
- It does not look inside nested stacks; run it on each of them.
- Some values cannot be compared, for example the source code of a Lambda function.

Running drift detection needs permission for the detection actions, such as `cloudformation:DetectStackDrift`, and read permission on each resource being checked. It can be run on a stack in one of four states: `CREATE_COMPLETE`, `UPDATE_COMPLETE`, `UPDATE_ROLLBACK_COMPLETE` or `UPDATE_ROLLBACK_FAILED`.

The result also shows *how* a property differs: a value that is not equal to the expected one, a property that was removed, or an item added to a list. Equal values written differently, such as 1 GB against 1024 MB, can be reported as drift.

## How the exam asks

- *"See which resources will be replaced before the update runs."* Create a change set and read it.
- *"A second person must approve the changes before they apply."* Create the change set, have it reviewed, then execute it.
- *"No update may replace or delete the production database."* A stack policy that denies `Update:Replace` and `Update:Delete` on it.
- *"Find out whether someone edited resources by hand."* Drift detection.

The traps:

- Treating a change set as a dry run that proves the update will succeed.
- Expecting a stack policy to protect against changes made outside CloudFormation.
- Setting a stack policy with only a `Deny` statement, which blocks every other update too.
- Assuming drift detection repairs anything.
- Assuming a small property change cannot replace a resource. Check the change set.

## Recap

- Updates touch only what changed, with no interruption, some interruption or replacement.
- A change set previews the update; executing it applies it.
- A stack policy protects resources during updates and denies whatever it does not allow.
- Drift detection finds manual changes to explicitly set properties.

## Sources

- [How CloudFormation works](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cloudformation-overview.html)
- [Understand update behaviors of stack resources](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-update-behaviors.html)
- [Update CloudFormation stacks using change sets](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-updating-stacks-changesets.html)
- [CloudFormation template Transform section](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/transform-section-structure.html)
- [Prevent updates to stack resources](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/protect-stack-resources.html)
- [Detect unmanaged configuration changes with drift detection](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-stack-drift.html)
