export function convertToBengaliDigits(numStr: string): string {
  if (!numStr) return '';
  const englishToBengali: Record<string, string> = {
    '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
    '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯'
  };
  return numStr.split('').map(char => englishToBengali[char] || char).join('');
}

export function replaceContactInfo(text: string, contactInfo: { phoneNumber: string; whatsappNumber: string; email: string; messengerUrl: string }): string {
  if (!text || !contactInfo) return text;
  
  const formattedPhone = contactInfo.phoneNumber || '';
  const formattedPhoneBengali = convertToBengaliDigits(formattedPhone);
  
  const formattedWhatsapp = contactInfo.whatsappNumber || '';
  const formattedWhatsappBengali = convertToBengaliDigits(formattedWhatsapp);

  const email = contactInfo.email || '';

  let result = text;
  
  // Replace Bengali phone number placeholders/hardcoded instances
  result = result.replace(/০১৭০০০০০০০০/g, formattedPhoneBengali || '০১৭২৪২৪৮৫৮৪');
  result = result.replace(/01700000000/g, formattedPhone || '01724248584');
  result = result.replace(/01321832605/g, formattedPhone || '01724248584');
  
  // Replace WhatsApp instances
  result = result.replace(/\+৮৮০১৭০০০০০০০০/g, formattedWhatsappBengali ? ('+' + formattedWhatsappBengali) : '+৮৮০১৭২৪২৪৮৫৮৪');
  result = result.replace(/8801700000000/g, formattedWhatsapp || '8801724248584');
  result = result.replace(/\+8801700000000/g, formattedWhatsapp ? ('+' + formattedWhatsapp) : '+8801724248584');
  result = result.replace(/8801321832605/g, formattedWhatsapp || '8801724248584');
  result = result.replace(/\+8801321832605/g, formattedWhatsapp ? ('+' + formattedWhatsapp) : '+8801724248584');
  
  // Replace emails
  result = result.replace(/support@gazisports24\.com/gi, email || 'gazisports24@gmail.com');
  result = result.replace(/support@gazisportsonline\.com/gi, email || 'gazisports24@gmail.com');
  result = result.replace(/support@vipcommerce\.com/gi, email || 'gazisports24@gmail.com');
  
  return result;
}

export function formatPageContent(text: string): string {
  if (!text) return '';
  
  // Normalize line endings
  const normalized = text.replace(/\r\n/g, '\n');
  
  // Check if there is any HTML tag
  const hasHtml = /<[a-z/][^>]*>/i.test(normalized);
  if (!hasHtml) {
    // Convert double newlines to paragraphs, and single newlines to <br/>
    return normalized
      .split(/\n\n+/)
      .map(para => {
        const cleaned = para.trim().replace(/\n/g, '<br />');
        return cleaned ? `<p>${cleaned}</p>` : '';
      })
      .filter(p => p !== '')
      .join('');
  }
  
  // If it has HTML, safely convert newlines in text nodes to <br />
  const parts = normalized.split(/(<[^>]+>)/g);
  const formattedParts = parts.map(part => {
    if (part.startsWith('<') && part.endsWith('>')) {
      // This is an HTML tag, don't modify newlines inside it
      return part;
    } else {
      // This is a text node. If it consists purely of whitespace/newlines,
      // leave it unchanged to prevent extra space between tags like <ul> and <li>.
      if (part.trim() === '') {
        return part;
      }
      // Otherwise, convert newlines to <br />
      return part.replace(/\n/g, '<br />');
    }
  });
  
  return formattedParts.join('');
}

/**
 * Helper to get the correct dynamic WebSocket URL for support chats.
 * Fallbacks to localhost:5000 in dev and api.gazisportsonline.com in production,
 * but dynamically reads import.meta.env.VITE_API_URL if configured.
 */
export function getWebSocketUrl(): string {
  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

  if (isLocalDev) {
    return `${wsProto}//localhost:5000/ws/chat`;
  }

  // In production: use the same host as the current page (nginx proxies /ws/chat to backend)
  return `${wsProto}//${window.location.host}/ws/chat`;
}

/**
 * Universal flexible category matching helper.
 * Matches product category in database with storefront/navigation category names,
 * seamlessly bridging 'Fitness Item' <-> 'Gym Equipment'/'Fitness', 'Sports Item' <-> 'Sports', etc.
 */
export function isCategoryMatch(
  productCategory: string | undefined | null,
  targetCategory: string | undefined | null
): boolean {
  if (!productCategory || !targetCategory) return false;
  const p = productCategory.trim().toLowerCase();
  const t = targetCategory.trim().toLowerCase();
  if (p === t) return true;

  // Fitness / Gym matching: 'fitness item', 'fitness', 'gym', 'gym equipment', 'gym & fitness'
  const isPFitness = p.includes('fitness') || p.includes('gym');
  const isTFitness = t.includes('fitness') || t.includes('gym');
  if (isPFitness && isTFitness) return true;

  // Sports matching: 'sports item', 'sports', 'sport'
  const isPSport = p.includes('sport');
  const isTSport = t.includes('sport');
  if (isPSport && isTSport) return true;

  // Trophy matching: 'trofy', 'trophy'
  const isPTrofy = p.includes('trof') || p.includes('troph');
  const isTTrofy = t.includes('trof') || t.includes('troph');
  if (isPTrofy && isTTrofy) return true;

  return false;
}


