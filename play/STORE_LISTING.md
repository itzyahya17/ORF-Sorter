# BioLoom on Google Play

Package name: `automation.yahya.bioloom`
Website: `https://orf-sorter.pages.dev`
Privacy policy URL: `https://orf-sorter.pages.dev/privacy`

The privacy page is in the app at `/privacy`. It is public only after BioLoom is deployed. Ask before deploying.

## Short description (80 characters max)

Bioinformatics workbench. Files stay on your device.

## Full description

BioLoom is a bioinformatics workbench for sequences, genes and protein structures.

ORF Sorter is ready now. It takes GeneMark gene predictions and a bacterial genome, then sorts every gene by its start codon (ATG, GTG, TTG and others). You get a genome map, a gene table, start codon stats, and the 3D structure of a protein.

Your files stay on your device. The browser version keeps projects in the browser. The Windows app keeps them in a folder you choose. BioLoom does not ask you to sign in.

Looking up a 3D structure contacts public databases (UniProt, RCSB PDB, AlphaFold, ESMFold) so those sites see that request. BioLoom does not collect that data.

More tools are on the way: search, sequences, alignment and proteins.

Yahya Automation

## Graphics

- Feature graphic: `play/graphics/feature-1024x500.png` (1024 by 500)
- Phone screenshots: `play/graphics/phone-*.png`
- Tablet screenshots: `play/graphics/tablet-*.png`

## Store settings

- App name: BioLoom
- Default language: English (United States)
- App or game: App
- Free
- Category: Education
- Ads: No
- In-app purchases: No
- Designed for children: No
- Contact: the email on the Play Console account

## Content rating answers

Answer "no" to violence, sexual content, bad language, controlled substances, gambling, and user-to-user sharing. The app does not collect location or personal information. It is a science tool, not directed at children. The expected rating is Everyone.

## Data safety answers

- Collect or share user data: No
- Files the user opens stay on the device (browser storage, or a folder in the Windows app)
- No account
- Network is used only to fetch a public structure or the sample genome. Yahya Automation does not store those requests
- The public sites use HTTPS
- Data deletion: there is no account to delete. Clearing the app storage removes projects saved in the browser

## After the first upload

Play App Signing creates a second certificate. Copy its SHA-256 from Play Console (App signing) and add it next to the upload fingerprint in `frontend/public/.well-known/assetlinks.json`, then deploy the site again. The Android window drops the browser bar only when that file matches the key Play uses to sign the installed app.
