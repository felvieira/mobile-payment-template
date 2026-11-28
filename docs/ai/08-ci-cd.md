# Web and Android CI

The **Web** workflow runs tests and a production build on pull requests and pushes. A manual dispatch with `deploy=true` from the default branch may call the Coolify webhook from the `production` environment. Set `COOLIFY_DEPLOY_WEBHOOK` there. Configure server credentials in Coolify. Supply client-safe `NEXT_PUBLIC_*` values to the Docker build when needed.

The production entrypoint applies Prisma migrations before starting Next. Commit the generated migrations with schema changes. Reuse the app's database across redeploys.

The **Android Release** workflow builds an SDK 36 ARM64 APK and AAB on manual dispatch. The build job gets signing inputs and the optional Firebase client configuration from `android-signing`. It verifies the artifact signatures before upload to GitHub Actions. With `publish_internal=true`, a separate job uses the account from `play-release` to create a draft on the Play internal track.

See the [starter guide](../starter-kit.md) for the required variables and local verification commands.
