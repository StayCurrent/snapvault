# Least-privilege OSS RAM policy template

SnapVault needs to list objects under its prefix, read/write/delete objects there, and read object metadata. It does **not** need bucket administration, ACL changes, lifecycle changes, or access to other prefixes.

Create a dedicated RAM user for SnapVault, create an AccessKey for that user, and attach a custom policy. Replace `my-snapvault-bucket` and `snapvault` with your bucket and the prefix configured in the plugin. The prefix in this example is the default `snapvault`.

```json
{
  "Version": "1",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "oss:ListObjects"
      ],
      "Resource": [
        "acs:oss:*:*:my-snapvault-bucket"
      ],
      "Condition": {
        "StringLike": {
          "oss:Prefix": [
            "snapvault/*"
          ]
        }
      }
    },
    {
      "Effect": "Allow",
      "Action": [
        "oss:GetObject",
        "oss:PutObject",
        "oss:DeleteObject"
      ],
      "Resource": [
        "acs:oss:*:*:my-snapvault-bucket/snapvault/*"
      ]
    }
  ]
}
```

Notes:

- Keep the bucket **private**. Do not enable public read or list access.
- The plugin uses `ListObjectsV2`, `GetObject` (and `HEAD`), `PutObject`, and `DeleteObject`. It does not use multipart, copy, ACL, lifecycle, or bucket-info APIs in 0.6.3.
- `ListObjects` is a bucket-level action; the `oss:Prefix` condition above restricts listing to the backup prefix. If your account setup rejects that condition, remove the condition for evaluation only, understand that the credential can then list that bucket, and keep object read/write/delete scoped to the prefix. Verify the final policy with Alibaba Cloud's RAM policy simulator before using a real vault.
- The plugin only writes below `<prefix>/<backup-set-id>/` and a temporary probe below `<prefix>/.snapvault-probe/`, and only deletes objects in its own backup-set namespace or its probe. The bucket policy is the stronger boundary and should scope the credential to the prefix.
- Use a dedicated RAM user. Never paste an Alibaba Cloud root-account AccessKey into any plugin.
- Disable/delete the AccessKey when you stop using the plugin. Clearing a SnapVault plan only clears the local SecretStorage copy.
- If you enable OSS versioning as an extra safety net, configure a noncurrent-version lifecycle rule. Otherwise overwritten/deleted objects may remain billable even after SnapVault's own trash and grace periods have elapsed.

This template is documentation, not a guarantee that every Alibaba Cloud account type accepts the same condition syntax. It has not been applied against a live OSS account in this environment.
