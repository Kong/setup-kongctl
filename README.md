# setup-kongctl

Install [kongctl](https://github.com/Kong/kongctl) so that it can be used in your GitHub Actions workflows

Add the following to your `steps` definition to install the latest version of `kongctl`:

```yaml
- uses: kong/setup-kongctl@v1
```

## Sample workflow

```yaml
on:
  push:
    branches:
      - main
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: kong/setup-kongctl@v1
      - run: kongctl version
```

You can also specific a specific version to install with the `kongctl-version` input:

```yaml
- uses: kong/setup-kongctl@v1
  with:
    kongctl-version: 0.3.8
```

## Capturing output

If you need to capture the output for use in a later step, you can add a wrapper script which exposes `stdout` and `stderr` by passing the `wrapper` input and setting it to `true`:

```yaml
steps:
  - uses: kong/setup-kongctl@v1
    with:
      kongctl-version: 0.3.8
      wrapper: true
  - run: kongctl version
    id: kongctl_version
  - run: echo '${{ toJson(steps.kongctl_version.outputs) }}'
```

This would produce the following output:

```json
{
  "stderr": "",
  "stdout": "kongctl version 0.3.8\n"
}
```

