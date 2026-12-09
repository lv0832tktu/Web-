import type { Asset, Project, Section, SectionType } from '../../lib/contracts'
import type { Sector } from '../../lib/design/planner-schema'
import { newProject, newSection } from '../../lib/library'
import { buildComposition } from '../../lib/composition'
import { propose } from '../../lib/research/creative'
import { emptyResearch } from '../../lib/research/schema'

type Block = [SectionType, string, string, string, Section['tone'], Section['items']?]
type Sample = {
  slug: string; name: string; sector: Sector; type: Project['type']; brief: string; description: string
  hero: [string, string, string]; alt: string; action: string; blocks: Block[]
}
const item = (title: string, text: string) => ({ title, text })
export const samples: Sample[] = [
  {
    slug: '01-kasane', name: 'KASANE / 重ね', sector: 'luxury-cosmetics', type: 'brand',
    brief: '高級化粧品の公式サイト。暖色。縦組み。琥珀色のガラスと朝の余白。',
    description: '琥珀色のガラスをモチーフにした、架空のスキンケアブランド。',
    hero: ['KASANE / SKINCARE ATELIER', '静けさを、\nひとしずく。', '一日の始まりに、手を止める。琥珀の器から着想したスキンケアの時間。'],
    alt: '砂色の台に並ぶ琥珀色の瓶と低いジャーのCG', action: '器と素材を見る',
    blocks: [
      ['BrandStory', '01 / PHILOSOPHY', '朝の余白をつくる', '光が移ろう窓辺に、二つの器を置く。重ねが描くのは、物を増やすことより、ひとつの動作を丁寧に味わう時間です。', 'surface'],
      ['ProductDetails', '02 / OBJECTS', '二つの琥珀', '瓶とジャーは同じ色で揃え、高さと肩の形を変えました。並べたときにも、手に取るときにも、輪郭が見分けられます。', 'base',
        [item('ローションの器', '細長い肩と深い琥珀色。'), item('クリームの器', '低い重心と丸みのある蓋。')]],
      ['CTA', '03 / ATELIER', '器に込めた考え方', 'このページは架空ブランドの公式サイトデモです。製品の販売はありません。', 'primary'],
    ],
  },
  {
    slug: '02-luome', name: 'LUOME / 露面', sector: 'skincare', type: 'sales',
    brief: '美容液の縦長LP。寒色で、水面と青いボトル。横組みのみ。',
    description: '青いスポイト瓶の美容液を題材に、選ぶ前の疑問を順に解く架空のセールスLP。',
    hero: ['LUOME / SERUM 01', 'ひと滴から、\n夜の支度。', '洗顔後からクリームまで。手順がひと目で分かる、美容液のコンセプト。'],
    alt: '水色の台に立つ青いガラスのスポイト瓶のCG', action: '使用イメージを見る',
    blocks: [
      ['HowToUse', '01 / ROUTINE', '夜の支度、三つの動作', '以下はコンセプト展示のための使用イメージです。', 'surface',
        [item('準備', '洗顔後、清潔な手で容器を開けます。'), item('手のひらへ', 'スポイトの先を手に触れさせず、手のひらに取ります。'), item('仕上げ', 'いつもの手順に戻り、容器を閉じます。')]],
      ['ProductDetails', '02 / BOTTLE', '一滴を見届ける器', '透明感のある青いガラスとスポイトの輪郭を、水面の光で描きました。', 'base'],
      ['FAQ', '03 / GUIDE', '購入を検討する前に', '', 'surface',
        [item('実際に購入できますか？', '架空商品のためお買い求めいただけません。'), item('全成分はどこで確認できますか？', '処方と全成分は設定していません。')]],
      ['CTA', '04 / BEFORE BUYING', '確認事項を読み返す', '全成分、価格、配送条件を確認してから購入先へ進む導線を想定したデモです。', 'primary'],
    ],
  },
  {
    slug: '03-grain-note', name: 'Grain Note / 粒のノート', sector: 'supplements', type: 'sales',
    brief: 'サプリメントの販売LP。静止。オリーブ色の緑系。表示項目を整理した読みやすい商品情報。',
    description: '表示の読みやすさをテーマにした、架空のサプリメント商品情報ページ。',
    hero: ['GRAIN NOTE / LABEL STUDY', 'ラベルから、\n選ぶ。', '原材料、内容量、注意事項。買う前に知りたいことを、ひとつずつ確認するためのデモです。'],
    alt: '深い緑の容器と手前に並ぶ数粒のサンプルのCG', action: '表示情報を確認する',
    blocks: [
      ['ProductDetails', '01 / LABEL', '表示情報の見方', '', 'surface',
        [item('原材料', '架空の展示用パッケージです。原材料は未設定。'), item('内容量', '未設定。実際の商品表示には確定値を記載します。'), item('摂取の目安', '未設定。デモページに摂取量は掲載しません。')]],
      ['FAQ', '02 / BUYING GUIDE', 'よくある確認事項', '', 'base',
        [item('効果に関する記載はありますか？', 'このデモには効果効能の情報を掲載していません。'), item('定期購入できますか？', 'このデモに注文機能はありません。')]],
      ['CTA', '03 / CHECK THE LABEL', '表示をもう一度確認する', '未設定の項目は、商品情報の確定後に更新してください。', 'primary'],
    ],
  },
  {
    slug: '04-mawari', name: '間割設計室', sector: 'corporate', type: 'brand',
    brief: '建築企業のコーポレートサイト。寒色。余白と水平線で、事業と相談窓口を明確にする。',
    description: '空間企画・設計・運用を題材にした、架空の建築設計会社のコーポレートサイト。',
    hero: ['MAWARI / SPATIAL DESIGN', '人が集まる場所を、\n考える。', '働く場所、学ぶ場所、立ち寄る場所。使い手の一日から考える設計室です。'],
    alt: '水平に重なるコンクリートと金属の建築模型のCG', action: '事業内容を見る',
    blocks: [
      ['ProductDetails', '01 / SERVICES', '場所が動き出すまで', '企画段階で使い方を言葉にし、図面へ落とし込み、使い手と確認する流れを想定しています。', 'base',
        [item('空間企画', '使う人と運営する人の要望を整理します。'), item('設計', '動線・家具・照明を合わせて検討します。'), item('運用の準備', '引き渡し後の使い方を確認します。')]],
      ['BrandStory', '02 / STUDIO', '模型を囲んで話す', '図面を読む人も、初めて空間を想像する人も、同じテーブルで話せるように。検討段階ごとに模型や図を作ります。', 'surface'],
      ['CTA', '03 / PROJECT INQUIRY', '相談前にまとめておくこと', '場所、使う人、予定時期の三つがあると相談を始めやすくなります。このサイトから実際のご相談は送れません。', 'primary'],
    ],
  },
  {
    slug: '05-orbite', name: 'ORBITE / オービット', sector: 'creative', type: 'brand',
    brief: 'クリエイティブなモーション制作。暗色のシネマ調。大判画像。形が視線を引き込む構成。',
    description: '形と動きを使った映像制作の流れを紹介する、架空のクリエイティブサービス。',
    hero: ['ORBITE / MOTION STUDIO', '形に、\n軌道を。', '一枚のスケッチから、ブランドの動き方を考える。モーションスタディのための架空スタジオ。'],
    alt: '暗い背景から浮かぶ錆色のねじれた輪のCG', action: '制作の流れを見る',
    blocks: [
      ['ProductDetails', '01 / PROCESS', '形を決め、動きを見つける。', '', 'surface',
        [item('Sketch', '輪郭を描く。'), item('Motion', '速度と止まり方を試す。'), item('Sequence', '音がなくても流れが伝わるか確かめる。')]],
      ['BrandStory', '02 / PROJECT NOTES', '静止画にも、始まりがある。', '輪の表面をかすめる光は、視線が流れる方向を示すためのものです。一本の輪郭と一色の光から、映像の入り方を考えます。', 'base'],
      ['CTA', '03 / PROJECT BRIEF', '制作前の準備', '用途、尺、使用予定の媒体をまとめておくと制作を始めやすくなります。問い合わせフォームはデモの範囲外です。', 'primary'],
    ],
  },
]

const stamp = '2026-12-09T00:00:00.000Z'
const idFor = (sample: number, entry: number) => `00000000-0000-4000-8000-${String((sample + 1) * 100 + entry).padStart(12, '0')}`

export function composeSample(sample: Sample, index: number) {
  const initial = newProject(sample.name, sample.type)
  const id = (entry: number) => idFor(index, entry)
  const asset: Asset = {
    id: id(90), name: sample.slug + '.webp', mime: 'image/webp', width: index === 4 ? 1440 : 960, height: index === 4 ? 810 : 760,
    source: 'M9 original Blender render', license: 'M9用のオリジナルCG。第三者素材の使用なし。',
    createdAt: stamp, purpose: 'Hero',
  }
  const demo = '架空デモ'
  const target = '#' + id(3)
  const [eyebrow, heading, body] = sample.hero
  const sections = [
    newSection('Header', { id: id(1), heading: sample.name, items: [
      item(sample.action, target),
      item(sample.type === 'sales' ? 'ご案内' : '概要', '#' + id(sample.blocks.length + 2)),
    ] }),
    newSection('Hero', { id: id(2), eyebrow: eyebrow + ' / ' + demo, heading, body,
      variant: 'split', assetId: asset.id, alt: sample.alt, fit: 'cover', cta: sample.action, href: target }),
    ...sample.blocks.map(([type, eyebrow, heading, body, tone, items], position) => newSection(type, {
      id: id(position + 3), eyebrow, heading, body, tone, items: items ?? [],
      ...(type === 'CTA' ? { cta: 'このページの案内を見る', href: target } : {}),
      ...(type === 'BrandStory' && sample.sector === 'luxury-cosmetics'
        ? { assetId: asset.id, alt: sample.alt, variant: 'split', fit: 'cover' } : {}),
    })),
    newSection('Footer', { id: id(95), heading: sample.name + ' / 架空デモ' }),
  ]
  const project: Project = {
    ...initial, id: id(0), updatedAt: stamp, description: sample.description,
    assets: { [asset.id]: asset },
    research: { ...emptyResearch, productName: sample.name, notes: sample.brief, facts: [
      { field: 'description', value: sample.description, source: null, status: 'user-provided', retrievedAt: stamp, confidence: 1 },
    ] },
    order: sections.map(section => section.id),
    sections: Object.fromEntries(sections.map(section => [section.id, section])),
  }
  const creative = { ...propose(project.research!, project.type), outline: sections.map(section => section.type), approvedAt: stamp }
  return { asset, project: buildComposition(project, creative, sample.type === 'brand') }
}
