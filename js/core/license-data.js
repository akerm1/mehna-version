// Licence constants. PUBLIC key only — the private key lives in the keygen
// workflow (tools/license-private.pem) and is never shipped or committed.
const LICENSE_CONFIG = {
  appName: 'Voyllar',
  supportPhone: '+213676139309',
  supportText: 'Contactez-nous pour activer votre licence.',
  tokenPrefix: 'VLL1'
};
const LICENSE_PUBLIC_KEY = 'MCowBQYDK2VwAyEAi08N9zlBExSV8X2QVdHiIZPEyFJ/vkFiIfsGbpzJNm0=';

// Node (tools/keygen.js, electron/main.js) needs the same constants; browsers
// just use the globals above.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { LICENSE_CONFIG, LICENSE_PUBLIC_KEY };
}
