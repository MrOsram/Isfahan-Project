import { CA } from "./assets.js";
import { clamp } from "../shared/utils.js";

const BT={
 th:{w:1.06,n:'تالار فرمانروا',s:4,max:8,base:500,eff:'حداکثر سطح بقیهٔ ساختمان‌ها را تعیین می‌کند؛ ارتقایش با امتیاز کشف باز می‌شود.',img:'th'},
 vault:{w:1,n:'خزانهٔ طلا',s:3,max:8,base:250,eff:'میزان سکه‌ای که می‌توانی ذخیره کنی.',img:'vault'},
 camp:{w:1,n:'کاروانسرای تجارت',s:4,max:8,base:300,eff:'هر ساعت برایت سکه تولید می‌کند.',img:'camp'},
 mine:{w:1,n:'معدن فیروزه',s:3,max:6,base:420,eff:'به‌مرور برایت فیروزه تولید می‌کند.',img:'mine'},
 tower:{w:1,n:'برج نگهبان',s:2,max:8,base:320,eff:'جان برج‌هایت را در آوردگاه بیشتر می‌کند.',img:'tower'},
 bazaar:{w:1,n:'بازارچهٔ همکاران',s:3,max:5,base:380,eff:'پاداش سکه‌ای پیشنهادهای کسب‌وکارهای همکار را بیشتر می‌کند.',img:'bazaar'},
 fountain:{w:0.95,n:'حوض باغ',s:2,max:5,base:220,eff:'از همهٔ فعالیت‌ها تجربهٔ بیشتری می‌گیری.',img:'fountain'},
 chest:{w:0.78,n:'گنج روزانه',s:2,max:1,img:'chest',eff:'هر روز یک هدیهٔ رایگان می‌گیری.'},
 hero:{w:0.95,n:'کاشف',s:1,max:1,img:'hero',eff:'شخصیتت را در پایگاه نشان می‌دهد.'}
};
const BASE_LAYOUT=[
 {id:'th',t:'th',gx:9,gy:9},{id:'vault',t:'vault',gx:4,gy:9},{id:'camp',t:'camp',gx:14,gy:9},
 {id:'mine',t:'mine',gx:14,gy:4},{id:'tw1',t:'tower',gx:4,gy:4},{id:'tw2',t:'tower',gx:16,gy:15},
 {id:'bazaar',t:'bazaar',gx:9,gy:15},{id:'fountain',t:'fountain',gx:9,gy:5},{id:'chest',t:'chest',gx:5,gy:15},{id:'hero',t:'hero',gx:13,gy:15}
];
const TH_DP=[0,0,20,50,90,140,200,270,350]; /* discovery points needed to reach Town Hall level n */
const LEAGUES=[
 {min:0,n:'دروازهٔ دولت',c:'#9fb6c9'},{min:200,n:'باغ چهل‌ستون',c:'#5cc46a'},{min:500,n:'پل خواجو',c:'#34c7c0'},
 {min:900,n:'میدان نقش جهان',c:'#f2b53a'},{min:1400,n:'ایوان عالی‌قاپو',c:'#ff8f4a'},{min:2000,n:'گنبد شیخ لطف‌الله',c:'#e07cf0'}
];
const CHEST_T={
 silver:{n:'صندوق نقره',min:3,coins:[60,120],cards:6,img:'chest',tint:'silver'},
 gold:{n:'صندوق طلا',min:10,coins:[180,320],cards:14,gems:[2,5],img:'chest',tint:'gold'},
 discovery:{n:'صندوق کشف',min:0,coins:[80,160],cards:8,gems:[1,3],unlock:1,img:'chest',tint:'discovery'}
};
const CARD_UP=[0,2,4,10,20,50]; const CARD_COST=[0,50,150,400,1000,2000]; const CARD_MAX=6;
const START_CARDS=['guard','archer','golem','mage','meteor','ballista','scouts','frost'];
const LOCKED_CARDS=['sentinel','spark','volley','heal'];

const CARDS = {
  guard: {
    n: "نگهبان سنگی",
    art: "guard",
    cost: 3,
    hp: 720,
    dmg: 100,
    rate: 0.9,
    speed: 42,
    range: 27,
    count: 1,
    role: "خط مقدم",
    d: "جان و قدرت ضربهٔ متعادلی دارد؛ برای محافظت از تیراندازها به‌درد می‌خورد.",
  },
  archer: {
    n: "کمانداران جنگل",
    art: "archer",
    cost: 3,
    hp: 210,
    dmg: 48,
    rate: 1,
    speed: 39,
    range: 145,
    count: 2,
    role: "دوربرد",
    d: "دو کماندار دوربرد؛ پشت نیروهای مقاوم نگهشان دار.",
  },
  golem: {
    n: "غول خزه‌ای",
    art: "golem",
    cost: 5,
    hp: 1850,
    dmg: 145,
    rate: 1.5,
    speed: 24,
    range: 30,
    count: 1,
    buildings: true,
    role: "تانک / ساختمان‌زن",
    d: "جان زیادی دارد و آهسته حرکت می‌کند؛ مستقیم سراغ ساختمان‌ها می‌رود.",
  },
  mage: {
    n: "جادوگر توفان",
    art: "mage",
    cost: 4,
    hp: 390,
    dmg: 90,
    rate: 1.25,
    speed: 36,
    range: 130,
    count: 1,
    splash: 52,
    role: "آسیب منطقه‌ای",
    d: "با ضربه‌های زنجیره‌ای، نیروهای گروهی را هدف می‌گیرد.",
  },
  meteor: {
    n: "شهاب آتشین",
    art: "meteor",
    cost: 4,
    spell: true,
    radius: 88,
    dmg: 340,
    role: "طلسم هجومی",
    d: "به محدوده‌ای از نیروها آسیب می‌زند؛ روی برج‌ها فقط ۴۰٪ اثر دارد.",
  },
  ballista: {
    n: "بالستای سیار",
    art: "ballista",
    cost: 5,
    hp: 510,
    dmg: 170,
    rate: 1.7,
    speed: 24,
    range: 190,
    count: 1,
    buildings: true,
    role: "محاصره / دوربرد",
    d: "از فاصلهٔ دور به ساختمان‌ها شلیک می‌کند؛ بهتر است از آن محافظت کنی.",
  },
  scouts: {
    n: "پیشاهنگان",
    art: "scouts",
    cost: 2,
    hp: 155,
    dmg: 42,
    rate: 0.7,
    speed: 65,
    range: 24,
    count: 3,
    role: "گروهی / سریع",
    d: "سه نیروی سبک و سریع؛ مراقب حمله‌های منطقه‌ای باش.",
  },
  frost: {
    n: "انجماد",
    art: "frost",
    cost: 2,
    spell: true,
    radius: 95,
    dmg: 25,
    freeze: 3.2,
    role: "طلسم کنترلی",
    d: "دشمنان داخل محدوده را برای مدتی متوقف می‌کند.",
  },
  sentinel: {
    n: "پاسدار آهنین",
    art: "guard",
    cost: 4,
    hp: 1150,
    dmg: 80,
    rate: 1,
    speed: 31,
    range: 29,
    count: 1,
    role: "دفاع مقاوم",
    d: "نیرویی مقاوم برای متوقف کردن پیشروی دشمن.",
  },
  spark: {
    n: "جرقه‌زن",
    art: "mage",
    cost: 2,
    hp: 190,
    dmg: 62,
    rate: 1.15,
    speed: 48,
    range: 115,
    count: 1,
    role: "پشتیبان سبک",
    d: "نیرویی دوربرد و کم‌هزینه برای چرخش سریع‌تر کارت‌ها.",
  },
  volley: {
    n: "باران تیر",
    art: "archer",
    cost: 3,
    spell: true,
    radius: 115,
    dmg: 200,
    role: "طلسم منطقه‌ای",
    d: "محدودهٔ بزرگی را هدف می‌گیرد و برای مقابله با کمانداران و پیشاهنگ‌ها مناسب است.",
  },
  heal: {
    n: "چشمهٔ احیا",
    art: "frost",
    cost: 3,
    spell: true,
    radius: 100,
    heal: 350,
    role: "طلسم حمایتی",
    d: "بخشی از جان نیروهای خودی را پر می‌کند؛ روی برج‌ها اثری ندارد.",
  },
};

const SIEGE_GENERIC_RUIN='assets/combat/siege-ruins/common.webp';
const SIEGE_RUINS={th:'ruler-hall',tower:'guard-tower',vault:'gold-vault',camp:'trade-caravanserai',mine:'turquoise-mine',bazaar:'partner-bazaar',fountain:'garden-pool'};

export function dpFor(p, first) { let v = first ? 10 : 2; if (first && p.crowd < .35) v += 4; if (p.cat === "hidden") v *= 2; return v; }
export const cardArt = k => CA[CARDS[k].art];
export function arenaBuildingLevel(foe, team, id, playerLevel) {
  const levels = foe?.base?.lv || foe?.buildingLevels;
  const value = team === 0 ? playerLevel(id) : (levels?.[id] ?? foe?.lvl ?? 1);
  return clamp(Math.floor(Number(value) || 1), 1, BT[typeOf(id)].max);
}
export const typeOf = id => BASE_LAYOUT.find(b => b.id === id).t;

export { BT, BASE_LAYOUT, TH_DP, LEAGUES, CHEST_T, CARD_UP, CARD_COST, CARD_MAX, START_CARDS, LOCKED_CARDS, CARDS, SIEGE_GENERIC_RUIN, SIEGE_RUINS };
