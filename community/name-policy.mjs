// Match unmistakable terms and common disguises, not arbitrary substrings of names.
const severe = /(?:n+i+g{2,}(?:e+r+|a+)|f+a+g{2,}o+t+|t+r+a+n+n+y+|heilhitler|whitepower|killall(?:blacks|jews|gays)|kill(?:your|ur)self)/
const abusive = /^(?:x{0,3})(?:fuck(?:you|off|er|ing)?|motherfucker|cunt|bitch|asshole|wanker|dickhead|retard|retarded|shithead|nazi|fag|twat|pussy|bastard|hitler|adolfhitler|neonazi|kkk|kikes?|chinks?)(?:s|x{1,3})?$/
export function inappropriateName(value) {
  const s=value.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{Cf}]/gu,'')
  const words=s.split(/[^a-z0-9@$!]+/).filter(Boolean)
  const fold=t=>t.replace(/[013457@$!]/g,c=>({'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','@':'a','$':'s','!':'i'})[c])
  const joined=fold(words.join(''))
  return severe.test(joined) || [...words,words.join('')].some(word=>
    [word,word.replace(/^\d+|\d+$/g,'')].some(part=>abusive.test(fold(part))))
}
