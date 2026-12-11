# Wheelchair Works | Website and shop analytics dashboard

Front end of the live analytics dashboard for wheelchairworks.ca and shop.wheelchairworks.ca, built by Woods.

- Hosted on GitHub Pages and embedded in a password-protected page on wheelchairworks.ca.
- Data comes from a Google Apps Script web app that reads two Google Analytics 4 properties (the Webflow website and the Shopify store) and refreshes every hour.
- The data endpoint and access key are passed in the iframe URL (`?api=...&k=...`). This repository holds no keys and no client data.
- For a local preview with generated sample data, serve the folder and open `index.html?data=<path to sample.json>`.

Files: `index.html`, `styles.css`, `app.js`, `config.js`.
