/**
 * Convert HTML to plain text for email previews
 */
export function htmlToText(html: string): string {
  if (!html) return '';
  
  // Create a temporary element to parse HTML
  const temp = document.createElement('div');
  temp.innerHTML = html;
  
  // Get text content (strips all HTML tags)
  const text = temp.textContent || temp.innerText || '';
  
  // Clean up whitespace
  return text.trim().replace(/\s+/g, ' ');
}

/**
 * Truncate text to specified length with ellipsis
 */
export function truncateText(text: string, maxLength: number = 100): string {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength).trim() + '...';
}

/**
 * Get preview text from HTML email body
 */
export function getEmailPreview(html: string, maxLength: number = 100): string {
  const plainText = htmlToText(html);
  return truncateText(plainText, maxLength);
}
