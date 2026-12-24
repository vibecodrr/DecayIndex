// Shared by the live write paths and the owner preview. Do not log submissions.
const substitutions={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','@':'a','$':'s','!':'i','а':'a','е':'e','і':'i','о':'o','с':'c','х':'x','у':'y','р':'p','ѕ':'s','ӏ':'l','α':'a','ο':'o'}
const rules=[
  ['Hateful slur',/n+i+g{2,}(?:e+r+|a+)|f+a+g{2,}o+t+|t+r+a+n+n+y+/],
  ['Hate or extremist slogan',/heilhitler|whitepower|whitesupremacyforever|(?:kill|gas|exterminate|deathto)(?:all)?(?:the)?(?:blacks|jews|gays|muslims|immigrants|transpeople|blackpeople|gaypeople|disabledpeople|asians)/],
  ['Encouraging self-harm',/(?:kill|hang)(?:your|ur)sel(?:f|ves)|(?:go|just)kys/],
  ['Directed threat',/(?:iwill|ill|imgonna|imgoingto|gonna)(?:kill|rape|murder|shoot|stab)(?:you|u|him|her|them)/],
  ['Sexual exploitation or solicitation',/(?:child|kid|kiddie|underage|minor|teen|baby)porn|(?:buy|sell|share|trade|send)(?:me)?csam|(?:send|show)(?:me|us)?(?:your)?(?:nudes|nakedpics|boobs|tits|dickpics)|(?:rape|molest)(?:kids|children)/]
]
export function moderationReason(value,mode='text'){
  const clean=value.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{Cf}]/gu,'')
  const words=clean.replace(/!+(?=\s|$)/g," ").replace(/[013457@$!аеіосхурѕӏαο]/gu,c=>substitutions[c]).split(/[^a-z]+/).filter(Boolean)
  const joined=words.join('')
  if(/\b(?:rape|molest|groom)\s+(?:you|her|him|them|minors|kids|children)\b/.test(words.join(' ')))return 'Sexual abuse'
  const simple=joined.replace(/([a-z])\1{2,}/g,'$1$1')
  for(const [reason,pattern] of rules)if(pattern.test(simple)||pattern.test(joined))return reason
  if(words.some(w=>/^(?:kikes?|chinks?|fags?|retards?|kys)$/.test(w)))return 'Abusive term'
  if(mode!=='text'){
    if(/(?:pornhub|childrapist|childmolester|sendnudes|neonazi|xxxporn|sexcam)/.test(joined))return 'Abusive or explicit name'
    const name=clean.replace(/^[0-9]+|[0-9]+$/g,'').replace(/[013457@$!аеіосхурѕӏαο]/gu,c=>substitutions[c]).replace(/[^a-z]/g,'')
    if([joined,name].some(part=>/^(?:x{0,3})(?:nazi|hitler|adolfhitler|neonazi|kkk|kys|fag|retard|retarded|kikes?|chinks?|fuckyou|fuckoff|porn|sex|rapist|pedo|pedophile|paedophile)(?:s|x{1,3})?$/.test(part)))return 'Abusive or explicit name'
  }
  return ''
}
export const inappropriateName=value=>!!moderationReason(value,'username')
