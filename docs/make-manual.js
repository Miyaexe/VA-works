// docs/manual.html から manual.pdf を作り直す: node docs/make-manual.js
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto("file://" + path.join(__dirname, "manual.html"));
  await p.pdf({ path: path.join(__dirname, "..", "manual.pdf"), preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: '<div style="width:100%;text-align:center;font-size:8px;color:#868e96"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
  await b.close();
})();
