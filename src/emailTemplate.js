export const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Inline styles only: email clients ignore <style> blocks and external CSS.
function styleContent(html) {
  return html
    .replace(/<h2(\s|>)/g, '<h2 style="font-size:20px;margin:18px 0 8px;color:#111;"$1')
    .replace(/<blockquote(\s|>)/g, '<blockquote style="margin:12px 0;padding:8px 14px;border-left:3px solid #FF5F00;color:#444;background:#fff7f2;"$1')
    .replace(/<a /g, '<a style="color:#FF5F00;" ')
    .replace(/<p(\s|>)/g, '<p style="margin:0 0 12px;"$1');
}

export function buildHtml({ bodyHtml, signature, branded, fromName, fromEmail }) {
  const sig = signature?.trim()
    ? `<div style="margin-top:22px;padding-top:14px;border-top:1px solid #eee;color:#555;font-size:14px;">${escapeHtml(
        signature.trim()
      ).replace(/\n/g, "<br>")}</div>`
    : "";
  const content = styleContent(bodyHtml) + sig;

  if (!branded) {
    return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#111;">${content}</div>`;
  }

  return `<!doctype html><html><body style="margin:0;padding:0;background:#f4f4f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:28px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border-radius:10px;overflow:hidden;">
<tr><td style="background:#0a0a0a;padding:20px 28px;border-bottom:3px solid #FF5F00;">
<span style="font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:800;letter-spacing:3px;color:#ffffff;">ZINTH<span style="color:#FF5F00;">LABS</span></span>
</td></tr>
<tr><td style="padding:28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#1a1a1a;">
${content}
</td></tr>
<tr><td style="padding:16px 28px;background:#fafafa;border-top:1px solid #eee;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#888;">
${escapeHtml(fromName)} · <a href="mailto:${escapeHtml(fromEmail)}" style="color:#FF5F00;text-decoration:none;">${escapeHtml(
    fromEmail
  )}</a> · <a href="https://zinthlabs.in" style="color:#888;">zinthlabs.in</a>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

export function buildText({ plain, signature }) {
  return [plain.trim(), signature?.trim()].filter(Boolean).join("\n\n");
}
