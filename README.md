# VirVentures Etsy uploader

Run **Start Etsy Uploader.cmd**. It starts the uploader in the background and opens http://localhost:8787/upload in your default browser. If the uploader is already running, it opens the existing instance. Run the launcher again after restarting your computer.

The approved Etsy app is connected to VirVenturesInc. The additional callback is `http://localhost:8787/oauth/callback`. Existing website callbacks are preserved. This server listens only on this computer's loopback interface.

## Upload products

1. Download the CSV template from the uploader. `ready-to-test.csv` is a filled example from your catalog; its SKU has already been processed, so importing it again should skip it.
2. Fill selling prices in USD, stock quantities, accurate descriptions, tags and materials. Supply shipment weight and dimensions with explicit units. Use the taxonomy search page to find a category ID.
3. Set `Eligible` to `yes` only for products reviewed against Etsy's creativity rules. This is a human review field, not automated certification. Commercial ready-made decor should not be relabeled as craft supplies.
4. Choose the shop's shipping, processing and return profiles. Upload the CSV, then click **Validate and preview**.
5. Review the results and click **Create drafts**. Follow progress under **Upload history**. Open and review drafts in Etsy before publishing.

The app currently supports sourced physical craft supplies without variations and one image per row hosted on `image.virventures.com`. It supports up to 1,000 rows per preview. It does not automatically convert the older 772-row import template, infer missing product facts, or publish listings.

Duplicate checks cover active, draft, inactive, expired and sold-out listings plus the local upload journal. The app creates drafts sequentially and stops a batch when a product fails. A failed or interrupted creation remains blocked in the journal to avoid duplicate creation. Inspect the linked draft and correct it before retrying; do not delete the journal casually. On a timeout without a listing ID, check Etsy for a partially created draft by title.

Credentials and OAuth tokens are stored in `.private`, excluded from Git. Do not share that folder or upload the whole application folder to public hosting. Access tokens refresh automatically while the refresh token remains valid. Reconnect from the home page if Etsy requires it. Internet access and access to Etsy's API are required while running.

Run `node test.js` for CSV parsing and validation checks. `node server.js` starts the local server. Node.js is already installed on this computer; the launcher points to its current location.

Official API documentation: https://developers.etsy.com/documentation/
