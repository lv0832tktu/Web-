import type { Asset, Project, Section, SectionType } from './contracts'

export const library: Record<SectionType, { label: string; group: string; items?: boolean; image?: boolean }> = {
  Header: { label: 'ヘッダー', group: 'ナビゲーション', items: true, image: true },
  Hero: { label: 'ヒーロー', group: '導入', image: true },
  CampaignBanner: { label: 'キャンペーン', group: '導入', image: true },
  ProductRail: { label: '商品一覧', group: '商品・特長', items: true, image: true },
  BrandStory: { label: 'ブランドストーリー', group: 'ストーリー', image: true },
  Benefits: { label: 'ベネフィット', group: '商品・特長', items: true, image: true },
  IngredientFeature: { label: '素材・成分の紹介', group: '商品・特長', image: true },
  IngredientGrid: { label: '素材・成分の一覧', group: '商品・特長', items: true, image: true },
  ProductDetails: { label: '商品情報', group: '商品・特長', items: true, image: true },
  Comparison: { label: '比較', group: '商品・特長', items: true },
  HowToUse: { label: '使い方', group: '商品・特長', items: true, image: true },
  Lifestyle: { label: 'ライフスタイル', group: 'ストーリー', image: true },
  EditorialImageText: { label: '画像とテキスト', group: 'ストーリー', image: true },
  Video: { label: '動画', group: 'ストーリー', image: true },
  Testimonial: { label: 'お客様の声', group: '信頼・検討', items: true },
  Awards: { label: '受賞・認証', group: '信頼・検討', items: true },
  Offer: { label: 'オファー', group: 'コンバージョン', image: true },
  FAQ: { label: 'よくある質問', group: '信頼・検討', items: true },
  CTA: { label: 'CTA', group: 'コンバージョン' },
  Footer: { label: 'フッター', group: 'ナビゲーション', items: true },
}

export const needsVerification = (type: SectionType) => type === 'Testimonial' || type === 'Awards'

export const terrace: Asset = {
  id: 'fe60c11a-ab0e-4aad-8e2e-dce128ed4cb1',
  name: 'terrace.webp',
  mime: 'image/webp',
  width: 960,
  height: 1280,
  source: 'projects/20261011-uminari-coffee/index.html（concept セクションのオリジナルイラスト）',
  license: 'リポジトリ内サンプル。商用転用前に権利を確認してください。',
  createdAt: '2026-12-08T00:00:00.000Z',
}

export function newSection(type: SectionType, values: Partial<Section> = {}): Section {
  return {
    id: crypto.randomUUID(), type, hidden: false, heading: '', eyebrow: '', body: '',
    variant: 'center', tone: 'base', spacing: 'normal', assetId: null, alt: '',
    focalX: 50, focalY: 50, fit: 'cover', cta: '', href: '', video: '', sources: [],
    verified: false, items: [], ...values,
  }
}

export function newProject(name: string, type: Project['type'], sample = false): Project {
  const header = newSection('Header', { heading: name })
  const hero = newSection('Hero', sample ? {
    eyebrow: 'UMI / SUNSET TERRACE',
    heading: '夕日に、\n会いに行く。',
    body: '波の音が届くテラスで、島の素材でつくる一杯を。',
    cta: '海鳴り珈琲について', variant: 'split', assetId: terrace.id,
    alt: '赤瓦の軒下から、夕暮れの海とテラス席を望むイラスト',
  } : { heading: name })
  const content = type === 'brand'
    ? newSection('BrandStory', sample ? {
      heading: '波の音を、\nいちばんの音楽に。',
      eyebrow: 'OUR STORY', body: '赤瓦の軒の下、サンゴ砂の浜に向かって、ゆっくり沈んでいく夕日を。',
      tone: 'surface',
    } : {})
    : newSection('Benefits')
  const end = type === 'brand' ? [] : [newSection('Offer'), newSection('FAQ')]
  const footer = newSection('Footer', { heading: name })
  if (sample) {
    hero.href = '#' + content.id
    header.cta = 'ストーリー'
    header.href = hero.href
  }
  const sections = [header, hero, content, ...end, footer]
  return {
    schemaVersion: 1, id: crypto.randomUUID(), name, type, updatedAt: new Date().toISOString(),
    description: sample ? '海沿いの架空カフェ「海鳴り珈琲」の制作サンプル。' : '',
    theme: {
      background: '#f5f3ec', surface: '#e5e8dd', text: '#202b29', primary: '#145c5b',
      accent: '#145c5b', onPrimary: '#ffffff', typography: 'serif',
    },
    order: sections.map(section => section.id),
    sections: Object.fromEntries(sections.map(section => [section.id, section])),
    assets: sample ? { [terrace.id]: terrace } : {},
  }
}
