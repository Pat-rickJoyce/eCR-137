/**
 * xslt-processor.js
 *
 * XSLT Transformation and XML Processing Functions
 * Part of the eCR-137 Electronic Case Reporting System
 *
 * This file handles transformation of CDA XML documents to HTML
 * using XSLT stylesheets for human-readable viewing.
 *
 * Dependencies:
 * - SaxonJS (vendor/saxon-js/SaxonJS2.rt.js) and js/cda-html-bundle.js
 * - DOMParser API
 *
 * @medical-software CRITICAL - Accurate transformation ensures proper document viewing
 */

/**
 * Fetch Local XSLT File
 * Loads an XSLT stylesheet from the local filesystem
 * @param {string} url - Path to the XSLT file
 * @returns {Promise<string>} XSLT content as string
 */
async function fetchXslt(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to load local XSLT file: ${url} (Status: ${res.status})`);
    }
    return res.text();
  } catch (error) {
    console.error(`Failed to fetch XSLT file ${url}:`, error);
    throw new Error(`Cannot load XSLT file: ${url}. Make sure the file exists in your project directory.`);
  }
}

/**
 * Debug XSLT Files
 * Diagnostic function to verify XSLT file integrity
 */
async function debugXsltFiles() {
  try {
    console.log('=== DEBUGGING XSLT FILES ===');

    const eicrXsl = await fetchXslt(EICR_XSL_URL);
    const rrXsl = await fetchXslt(RR_XSL_URL);

    console.log('eICR XSLT length:', eicrXsl.length, 'characters');
    console.log('eICR XSLT starts with:', eicrXsl.substring(0, 200));
    console.log('eICR XSLT contains stylesheet?', eicrXsl.includes('xsl:stylesheet'));

    console.log('RR XSLT length:', rrXsl.length, 'characters');
    console.log('RR XSLT starts with:', rrXsl.substring(0, 200));
    console.log('RR XSLT contains stylesheet?', rrXsl.includes('xsl:stylesheet'));

    // Check if files look like proper XSLT
    if (!eicrXsl.includes('<?xml') || !eicrXsl.includes('xsl:stylesheet')) {
      console.error('eICR XSLT appears to be invalid or corrupted');
    }
    if (!rrXsl.includes('<?xml') || !rrXsl.includes('xsl:stylesheet')) {
      console.error('RR XSLT appears to be invalid or corrupted');
    }

  } catch (error) {
    console.error('Failed to debug XSLT files:', error);
  }
}

/**
 * Debug XML Structure
 * Diagnostic function to verify XML document structure
 * @param {string} xmlString - XML document as string
 * @param {string} docType - Document type for logging (eICR/RR)
 */
function debugXmlStructure(xmlString, docType) {
  console.log(`=== DEBUGGING ${docType} XML ===`);
  console.log('XML length:', xmlString.length);
  console.log('First 500 characters:', xmlString.substring(0, 500));

  // Check for key elements the XSLT might be looking for
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');

  console.log('Root element:', doc.documentElement?.tagName);
  console.log('Namespace URI:', doc.documentElement?.namespaceURI);

  // Look for common CDA elements
  const commonElements = ['ClinicalDocument', 'component', 'structuredBody', 'section'];
  commonElements.forEach(element => {
    const found = doc.getElementsByTagName(element).length;
    console.log(`${element} elements found:`, found);
  });
}

/**
 * CDA to HTML Transformation
 * Renders a CDA eICR or RR to HTML with the CDA display stylesheets (CDAR2_eCR_eICR-2.xsl, CDAR2_eCR_RR.xsl),
 * run by SaxonJS from the compiled bundle in js/cda-html-bundle.js. Browsers no longer provide XSLTProcessor
 * (Chrome removed it in version 158), so the transformation does not use the browser's XSLT engine.
 *
 * @param {string} xmlString - The CDA XML document
 * @param {'eicr'|'rr'} kind - Which display stylesheet to apply
 * @returns {Promise<string>} Transformed HTML document
 * @throws {Error} If transformation fails
 */
let cdaHtmlPoolPromise = null;

// Each stylesheet reads its own text through document(''): parse it once, keyed by the URI the stylesheet resolves
function cdaHtmlDocumentPool() {
  if (!cdaHtmlPoolPromise) {
    const b = window.ECR137_CDA_HTML;
    cdaHtmlPoolPromise = Promise.all(Object.entries(b.docs).map(async ([rel, text]) => {
      const doc = await SaxonJS.getResource({ text, type: 'xml' });
      return [new URL(rel, document.baseURI).href, doc];
    })).then(entries => Object.fromEntries(entries));
  }
  return cdaHtmlPoolPromise;
}

async function cdaToHtml(xmlString, kind) {
  try {
    const b = window.ECR137_CDA_HTML;
    if (!window.SaxonJS || !b || !b[kind]) throw new Error('CDA rendering components did not load.');
    const pool = await cdaHtmlDocumentPool();
    const result = SaxonJS.transform({
      stylesheetInternal: b[kind].sef,
      stylesheetBaseURI: new URL(b[kind].stylesheet, document.baseURI).href,
      sourceText: xmlString,
      documentPool: pool,
      destination: 'serialized',
      // The stylesheets declare HTML 4.01, which the SaxonJS serializer does not write: serialize as HTML5
      outputProperties: { method: 'html', version: '5.0', 'html-version': 5, encoding: 'UTF-8' }
    }, 'sync');
    const html = result.principalResult;
    if (!html || !html.trim()) throw new Error('no output generated');
    return /^\s*<!DOCTYPE/i.test(html) ? html : '<!DOCTYPE html>\n' + html;
  } catch (error) {
    console.error('CDA to HTML transformation failed:', error);
    throw new Error(`CDA to HTML transformation error: ${error.message}`);
  }
}

/**
 * Transform eICR to HTML
 * Convenience wrapper for transforming eICR documents
 * @param {string} eicrXml - eICR XML document
 * @returns {Promise<string>} HTML representation
 */
async function transformEICRToHTML(eicrXml) {
    return cdaToHtml(eicrXml, 'eicr');
}

/**
 * Transform RR to HTML
 * Convenience wrapper for transforming RR documents
 * @param {string} rrXml - RR XML document
 * @returns {Promise<string>} HTML representation
 */
async function transformRRToHTML(rrXml) {
    return cdaToHtml(rrXml, 'rr');
}

// Expose functions globally for cross-module access
window.fetchXslt = fetchXslt;
window.cdaToHtml = cdaToHtml;
window.debugXmlStructure = debugXmlStructure;
window.transformEICRToHTML = transformEICRToHTML;
window.transformRRToHTML = transformRRToHTML;
