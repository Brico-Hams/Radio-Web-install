# Technical Controls of ISO/IEC 27001

Review of December 26, 2026 of RadiCodex 0.13.1 and Android 1.8.2 against the technical controls of Annex A of ISO/IEC 27001:2022.

**A software program cannot be certified in ISO/IEC 27001.** The organization is certified, along with its risk analysis, policies, and audits. This document shows which controls the program provides and which ones are missing. This is an internal code review, not an independent audit.

| Control | Status | What it does and what is missing | Evidence |
| --- | --- | --- | --- |
| A.5.15, A.8.3 Access control | Compliant | Denied by default; permissions per operator, station, and radio on each request. | `remote-access.cjs`, `remote-central.cjs` |
| A.5.16 Identity management | Partial | Unique identifiers. Panel administrators share the included radio client; the log indicates who opened the console. | `remote-admin.cjs` |
| A.5.17 Authentication information | Partial | PIN and passwords with scrypt. A local administrator password cannot be changed: the account must be revoked and another created. | `remote-admin.cjs` |
| A.5.18, A.8.2 Access rights | Compliant | Revocation is immediate and closes the consoles. Accounts, providers, programs, and DX cluster are changed only by the station owner. | `tests/remote-central-admin.test.cjs` |
| A.5.21 Supply chain | Partial | GitHub actions pinned by hash and locked npm dependencies. Gradle and F-Droid tools do not verify the hash of each dependency. | `.github/workflows/` |
| A.5.34 Privacy and protection of PII | Partial | No telemetry and logs without secrets. Revoking an operator keeps their name and callsign; deletion is manual. | `remote-access.cjs` |
| A.8.5 Secure authentication | Compliant | Signed single-use challenges, short sessions, lockout on failures, OIDC with PKCE, and signed SAML. | `remote-auth.cjs`, `remote-federation.cjs` |
| A.8.8 Vulnerabilities | Compliant | Dependabot and weekly audit. `npm audit` of 12-26-2026: 0 warnings in the program and in the console. | `.github/dependabot.yml`, `dependency-audit.yml` |
| A.8.9 Configuration | Compliant | Strict validation. Changing a radio's connection turns off its TX. | `remote-central.cjs` |
| A.8.10 Deletion | Partial | Access audit expires at 12 months. Panel logs are kept until the station owner deletes them. | `remote-access.cjs` |
| A.8.12 Data leakage | Compliant | Errors without internal values and credential search in the repository. | `scripts/check-secrets.cjs` |
| A.8.13 Backup | Partial | Encrypted backup with AES-256-GCM. Does not include logbooks, and the panel warns about it. | `remote-access-backup.cjs` |
| A.8.15 Logging | Compliant | Who, what, on whom, and with what result, in UTC. | `tests/remote-central-admin.test.cjs` |
| A.8.19 Installation of software | Partial | Signed updates. On Linux and macOS, the automatic update does not renew Node.js: the package must be reinstalled. | `ota-updater.cjs` |
| A.8.20 to A.8.22 Networks | Compliant | The panel only listens on the local machine. TLS with pinned fingerprint in multi-operator mode. The old mode remains the default. | `MODO-HEREDADO.md` |
| A.8.24 Cryptography | Compliant | TLS, P-256, AES-256-GCM, and scrypt. On Android, three credentials from old connections remain in the app's private store without added encryption. | `remote-tls.cjs` |
| A.8.25 to A.8.29 Development | Compliant | Automated tests before publishing. Signing keys are not available during tests. | `release-installers.yml`, `android.yml` |
| A.8.31, A.8.32 Environments and changes | Partial | All changes remain in Git. Publishing does not require the approval of a second person. | GitHub |

## Fixed in this review

- The DX cluster could point to this same machine and write to the radio control. Now it is rejected, and only the station owner configures it.
- The amplifier could remain in OPERATE with another band when using SPLIT or SAT.
- After a reconnection, transmission could be judged with VFO A before reading the SPLIT.
- The log did not state who was affected by a permission change.
- Open consoles remained alive after revocation or logout.
- The key that signs updates was available in pull requests, and the Android key during tests.
- The shared browser kept the previous operator's callsign in digital messages.
- There was no automatic vulnerability monitoring.

## Pending

| Risk | Level | In the meantime |
| --- | --- | --- |
| Administrators share the radio client included in the panel | Medium | Give each operator their own access |
| Node.js does not renew itself on Linux and macOS | Medium | Reinstall the package with each version |
| Gradle and F-Droid tools do not verify the hash of each dependency | Medium | Main versions pinned and keys out of tests |
| Signatures are made on the same GitHub machine that ran the tests | Medium | Locked dependencies and keys delivered only to the signing step |
| The password of a local administrator cannot be changed | Low | Revoke the account and create another |
| Deleting an operator's data | Low | Manually delete their `operator-logs` folder |
| Two addresses can exhaust the relay connections | Low | The LAN is not affected |
| Old Android credentials without added encryption | Low | Use multi-operator access, which stores its key in the secure store |
| The debug APK is published alongside the installers | Low | Install only `RadiCodex-X.Y.Z.apk` |

## Responsibility of the organization

Risk analysis, statement of applicability, policies, training, suppliers, off-site backups, log review, system time, incident response, and audits.
