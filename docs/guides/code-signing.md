# Code signing for Haoua Studio

Code signing puts the company's verified name on the installer and the app, so Windows shows it as the publisher instead of "Unknown publisher". Haoua Studio is unsigned up to 0.3.0; colleagues get past Windows' warning with `docs/guides/installing.md`. This page says which certificate to get as a company in the UAE, how long each takes, and what changes in the build once one exists.

Facts checked on 5 Nov 2026 (sources at the end); prices are list or reseller prices and change.

## What signing does and doesn't do

- Signing removes "Unknown publisher" and proves the file wasn't changed after we built it.
- **It doesn't remove SmartScreen's warning on day one.**
  - Since 2024, every certificate type (OV, EV or Microsoft's own service) builds SmartScreen reputation the same way: through people downloading and running files signed with that identity.
  - EV certificates used to skip the warning, and no longer do.
  - With the same identity on every release, the warning fades as colleagues install.
- **Company-managed PCs (Intune or Group Policy):** IT can trust our signature directly, which is the quickest way to no warnings at all.

## The options for a company in the UAE

| Option | Available to us | Cost (approximate) | Time to get | Notes |
| --- | --- | --- | --- | --- |
| **OV code signing certificate, cloud key** (DigiCert KeyLocker, SSL.com eSigner, GlobalSign, Sectigo through resellers) | Yes, worldwide | Certificate about $220 to $450 a year, plus the cloud signing service (about $180 a year or more at SSL.com, bundled at DigiCert) | About 1 to 5 business days after the paperwork is complete | **Recommended.** No hardware to ship to the UAE, and it signs from the build machine or CI |
| **OV certificate on a USB token** | Yes | About $220 to $450 a year, plus the token and courier | The same validation, plus 1 to 3 weeks for the token to reach the UAE through customs | Works, but the token must be plugged into the machine that builds each release |
| **EV certificate** | Yes | $400 or more a year | Usually 1 to 3 weeks; stricter checks | No SmartScreen advantage since 2024; only worth it if a client's procurement asks for EV |
| **Azure Artifact Signing** (Microsoft, formerly Trusted Signing) | **No**, for now | About $9.99 a month | A few business days | Microsoft lists organisations in the USA, Canada, the EU and the UK only. A UAE company qualifies only through a registered entity in one of those |
| **Our own certificate, trusted by company IT** | Yes, on company-managed PCs only | Free | As fast as IT can deploy it | Microsoft lists this for enterprise internal distribution. Doesn't help on PCs IT doesn't manage |

**Validity.** Since 1 March 2026, a code signing certificate can last at most 460 days (CA/Browser Forum ballot CSC-31), so plan to renew every year.

## What the CA will ask for

Have these ready to make validation quick:
- the company's **trade licence** (commercial registration);
- a way for the CA to confirm the company exists and its phone number. A **D-U-N-S number** (free from Dun & Bradstreet, though it can take a few weeks if you don't have one) or a listing in a public business register usually does. Without one, some CAs accept a letter from a lawyer or accountant;
- a phone call to the company's verified number, to confirm the person ordering is authorised.

**Recommendation.** Order an OV certificate with cloud key storage now. While validation runs, ask IT whether company PCs are managed. If they are, IT can also trust the signature for internal use.

## What changes in the build once we have one

Nothing in Haoua Studio's code changes.
- **Cloud signing:** the CA's tool signs from the command line; Tauri calls it for every file it signs. In `apps/editor/src-tauri/tauri.conf.json`, under `"bundle"`:

  ```json
  "windows": {
    "signCommand": "<the CA's signing command> %1",
    "nsis": { ... as now ... }
  }
  ```

  Examples are DigiCert's `smctl sign … --input %1` and SSL.com's `CodeSignTool sign … -input_file_path=%1`. The account credentials go in environment variables on the build machine, never in the repo.
- **USB token:** install its driver and certificate, then set `"certificateThumbprint"`, `"digestAlgorithm": "sha256"` and `"timestampUrl"` (the CA's timestamp server) under `"bundle" › "windows"`.

The release checklist (`docs/verification/release.md`) then checks the signature with `Get-AuthenticodeSignature`.

## Sources

- [Code signing options for Windows app developers](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options), Microsoft, updated 29 Aug 2026: Artifact Signing eligibility, OV and EV behaviour, and internal certificates.
- [SmartScreen reputation for developers](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation), Microsoft.
- [Code signing validity changes](https://www.globalsign.com/en/blog/code-signing-validity-changes), GlobalSign, and [the 460-day limit from 1 March 2026](https://www.encryptionconsulting.com/shorter-code-signing-cert/).
- [eSigner pricing for code signing](https://ssl.com/guide/esigner-pricing-for-code-signing/), SSL.com.
- [DigiCert vs Sectigo code signing, 2026](https://sslinsights.com/digicert-vs-sectigo-code-signing/), for typical OV prices (a reseller's figures).
