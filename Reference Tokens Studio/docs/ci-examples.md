# Token repository CI examples

Copy the built `dist-tools/validate-workspace.mjs` into your token repository as `tools/validate-tokens.mjs`. Keep its version aligned with the app. The app defaults to `dtcg-tokens` as its source directory; adjust the command if your project uses a different folder. These jobs read the repository with the platform's normal checkout permissions.

## GitLab CI

Add this job to `.gitlab-ci.yml` in the token repository:

```yaml
validate_tokens:
  image: node:22
  script:
    - node tools/validate-tokens.mjs dtcg-tokens
  rules:
    - if: '$CI_PIPELINE_SOURCE == "merge_request_event"'
    - if: '$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH'
```

For a single native token file, replace `dtcg-tokens` with its path, such as `tokens.json`. For a versioned workspace in folder mode, pass `tokens/workspace.json --check-generated`; for a single workspace file, pass that file path without `--check-generated`. A repository administrator can require the successful validation job and the team's normal review approval in the provider's branch rules.

