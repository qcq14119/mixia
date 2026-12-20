import {
  siGithub,
  siFigma,
  siGoogle,
  siNotion,
  siVercel,
  siCloudflare,
  siOpenai,
  siLinear,
  siSupabase,
  siDiscord,
  siStripe,
  siDocker,
  siGmail,
  siGooglecloud,
  siGooglegemini,
  siGoogledrive,
  siClaude,
  siAnthropic,
  siPerplexity,
  siHuggingface,
  siGitlab,
  siGitee,
  siApple,
  siIcloud,
  siFacebook,
  siInstagram,
  siTelegram,
  siX,
  siYoutube,
  siSlack,
  siSteam,
  siAmazon,
  siAmazonwebservices,
  siNetlify,
  siBitbucket,
  siLinkedin,
  siReddit,
  siSpotify,
  siNetflix,
  siTiktok,
  siAlibabacloud,
  siBaidu,
  siBilibili,
  siTencentqq,
  siProtonmail,
  siDropbox,
  siCanva,
  siPaypal,
  siAdobe,
  siBitwarden,
  siPinterest,
} from 'simple-icons'

type SymbolData = { path: string; hex: string }
function site(
  name: string,
  address: string,
  icon: SymbolData | null,
  aliases: string[] = [],
  color?: string,
) {
  const url = 'https://' + address
  const host = new URL(url).hostname.replace(/^www\./, '')
  return {
    name,
    url,
    icon,
    aliases: [name, host, ...aliases].map(normalize),
    color: color ?? (icon ? '#' + icon.hex : '#1673d2'),
  }
}

// 只比较本地词典的全名、别名和域名。前缀只用于候选，不自动指定网址。
function normalize(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '')
}
export const presets = [
  site('GitHub', 'github.com/', siGithub, [], '#20242d'),
  site('Google', 'myaccount.google.com/', siGoogle, [
    '谷歌',
    '谷歌账号',
    'Google账号',
    'google.com',
    'accounts.google.com',
  ]),
  site('ChatGPT', 'chatgpt.com/', siOpenai, ['chat.openai.com', 'ChatGPT网页版'], '#20242d'),
  site('Outlook', 'outlook.live.com/mail/', null, [
    'Microsoft Outlook',
    '微软邮箱',
    'Outlook邮箱',
    'Outlook个人版',
    'Outlook.com',
    'Hotmail',
    'hotmail.com',
    'live.com',
  ]),
  site('Outlook 工作版', 'outlook.office.com/mail/', null, [
    'Outlook企业版',
    'Outlook(工作)',
    'Outlook 365',
    'outlook.office365.com',
  ]),
  site('Microsoft', 'account.microsoft.com/', null, ['微软', '微软账号', 'microsoft.com']),
  site('Gmail', 'mail.google.com/', siGmail, ['谷歌邮箱', 'Google Mail', 'gmail.com']),
  site('OpenAI', 'platform.openai.com/', siOpenai, ['OpenAI API', 'openai.com'], '#159e84'),
  site('Claude', 'claude.ai/', siClaude, ['Claude AI']),
  site('Anthropic', 'console.anthropic.com/', siAnthropic, ['anthropic.com'], '#242424'),
  site('Gemini', 'gemini.google.com/', siGooglegemini, ['Google Gemini']),
  site('Perplexity', 'www.perplexity.ai/', siPerplexity, ['Perplexity AI'], '#188186'),
  site('Hugging Face', 'huggingface.co/', siHuggingface, [], '#d99700'),
  site('Google Cloud', 'console.cloud.google.com/', siGooglecloud, [
    'GCP',
    '谷歌云',
    'cloud.google.com',
  ]),
  site('Google Drive', 'drive.google.com/', siGoogledrive, ['谷歌云端硬盘', '谷歌网盘']),
  site('Apple', 'account.apple.com/', siApple, ['Apple ID', '苹果', '苹果账号', 'apple.com'], '#242424'),
  site('iCloud', 'www.icloud.com/', siIcloud),
  site('GitLab', 'gitlab.com/', siGitlab),
  site('Gitee', 'gitee.com/', siGitee, ['码云']),
  site('Bitbucket', 'bitbucket.org/', siBitbucket),
  site('Vercel', 'vercel.com/', siVercel, [], '#191919'),
  site('Cloudflare', 'dash.cloudflare.com/', siCloudflare, ['cloudflare.com'], '#f48121'),
  site('Supabase', 'supabase.com/dashboard', siSupabase, [], '#17a575'),
  site('Docker', 'hub.docker.com/', siDocker, ['Docker Hub', 'docker.com'], '#1c83f0'),
  site('Netlify', 'app.netlify.com/', siNetlify, ['netlify.com'], '#008d93'),
  site('AWS', 'console.aws.amazon.com/', siAmazonwebservices, [
    'Amazon Web Services',
    '亚马逊云',
    'aws.amazon.com',
  ]),
  site('阿里云', 'www.aliyun.com/', siAlibabacloud, ['Aliyun', 'Alibaba Cloud']),
  site('Notion', 'www.notion.so/', siNotion, ['notion.com'], '#191919'),
  site('Figma', 'www.figma.com/', siFigma),
  site('Linear', 'linear.app/', siLinear, [], '#575adf'),
  site('Discord', 'discord.com/app', siDiscord, [], '#5965ee'),
  site('Slack', 'slack.com/', siSlack),
  site('Telegram', 'web.telegram.org/', siTelegram, ['telegram.org', '电报']),
  site('YouTube', 'www.youtube.com/', siYoutube, ['油管']),
  site('X', 'x.com/', siX, ['Twitter', '推特', 'twitter.com'], '#191919'),
  site('Facebook', 'www.facebook.com/', siFacebook, ['脸书']),
  site('Instagram', 'www.instagram.com/', siInstagram, ['ins']),
  site('TikTok', 'www.tiktok.com/', siTiktok, [], '#191919'),
  site('LinkedIn', 'www.linkedin.com/', siLinkedin, ['领英']),
  site('Reddit', 'www.reddit.com/', siReddit),
  site('Pinterest', 'www.pinterest.com/', siPinterest),
  site('Steam', 'store.steampowered.com/', siSteam, ['steamcommunity.com'], '#153859'),
  site('Netflix', 'www.netflix.com/', siNetflix, ['奈飞']),
  site('Spotify', 'open.spotify.com/', siSpotify, ['spotify.com']),
  site('QQ邮箱', 'mail.qq.com/', siTencentqq, ['QQ Mail'], '#1673d2'),
  site('百度', 'www.baidu.com/', siBaidu, ['Baidu']),
  site('哔哩哔哩', 'www.bilibili.com/', siBilibili, ['B站', 'Bilibili']),
  site('Amazon', 'www.amazon.com/', siAmazon, ['亚马逊']),
  site('PayPal', 'www.paypal.com/', siPaypal, ['贝宝']),
  site('Stripe', 'dashboard.stripe.com/', siStripe, ['stripe.com'], '#635bff'),
  site('Proton Mail', 'mail.proton.me/', siProtonmail, ['protonmail.com']),
  site('Dropbox', 'www.dropbox.com/', siDropbox),
  site('Canva', 'www.canva.com/', siCanva, ['可画']),
  site('Adobe', 'account.adobe.com/', siAdobe, ['adobe.com']),
  site('Bitwarden', 'vault.bitwarden.com/', siBitwarden, ['bitwarden.com']),
]
export type Preset = (typeof presets)[number]
const names = new Map(presets.flatMap((p) => p.aliases.map((a) => [a, p] as const)))
export function matchName(name: string) {
  return names.get(
    normalize(name)
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/$/, ''),
  )
}
export function matchUrl(url?: string | null) {
  if (!url) return
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    return host.includes('.') ? names.get(host) : undefined
  } catch {
    return
  }
}
export function suggestions(name: string) {
  const term = normalize(name)
  if (!term) return presets.slice(0, 4)
  const exact = matchName(name)
  return presets.filter((p) => p !== exact && p.aliases.some((a) => a.startsWith(term))).slice(0, 4)
}

// 旧版浏览器偏好仅作回退。保存平台后使用数据库中的头像。
export function platformAvatar(p: { avatar?: string | null; id?: number }) {
  if (p.avatar) return p.avatar
  if (p.id) {
    try {
      const old = localStorage.getItem('am:platform-icon:' + p.id)
      if (old === 'initial') return old
      if (old && presets.some((item) => item.name === old)) return 'preset:' + old
    } catch {}
  }
  return 'auto'
}

export function resolveBrand(name: string, url?: string | null, override?: string) {
  if (override === 'initial') return
  if (override?.startsWith('preset:')) return presets.find((p) => 'preset:' + p.name === override)
  return matchName(name) ?? matchUrl(url)
}
