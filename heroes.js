const HEROES = [
  {
    "id": "ana",
    "name": "安娜",
    "english": "Ana",
    "role": "support",
    "image": "heroes/ana.png"
  },
  {
    "id": "anran",
    "name": "安燃",
    "english": "Anran",
    "role": "damage",
    "image": "heroes/anran.png"
  },
  {
    "id": "ashe",
    "name": "艾什",
    "english": "Ashe",
    "role": "damage",
    "image": "heroes/ashe.png"
  },
  {
    "id": "baptiste",
    "name": "巴蒂斯特",
    "english": "Baptiste",
    "role": "support",
    "image": "heroes/baptiste.png"
  },
  {
    "id": "bastion",
    "name": "堡垒",
    "english": "Bastion",
    "role": "damage",
    "image": "heroes/bastion.png"
  },
  {
    "id": "brigitte",
    "name": "布丽吉塔",
    "english": "Brigitte",
    "role": "support",
    "image": "heroes/brigitte.png"
  },
  {
    "id": "cassidy",
    "name": "卡西迪",
    "english": "Cassidy",
    "role": "damage",
    "image": "heroes/cassidy.png"
  },
  {
    "id": "dmon",
    "name": "D.Mon",
    "english": "D.Mon",
    "role": "tank",
    "image": "heroes/dmon.png"
  },
  {
    "id": "doctrine",
    "name": "血律",
    "english": "Doctrine",
    "role": "support",
    "image": "heroes/doctrine.png"
  },
  {
    "id": "domina",
    "name": "金驭",
    "english": "Domina",
    "role": "tank",
    "image": "heroes/domina.png"
  },
  {
    "id": "doomfist",
    "name": "末日铁拳",
    "english": "Doomfist",
    "role": "tank",
    "image": "heroes/doomfist.png"
  },
  {
    "id": "dva",
    "name": "D.Va",
    "english": "D.Va",
    "role": "tank",
    "image": "heroes/dva.png"
  },
  {
    "id": "echo",
    "name": "回声",
    "english": "Echo",
    "role": "damage",
    "image": "heroes/echo.png"
  },
  {
    "id": "emre",
    "name": "埃姆雷",
    "english": "Emre",
    "role": "damage",
    "image": "heroes/emre.png"
  },
  {
    "id": "freja",
    "name": "弗蕾娅",
    "english": "Freja",
    "role": "damage",
    "image": "heroes/freja.png"
  },
  {
    "id": "genji",
    "name": "源氏",
    "english": "Genji",
    "role": "damage",
    "image": "heroes/genji.png"
  },
  {
    "id": "hanzo",
    "name": "半藏",
    "english": "Hanzo",
    "role": "damage",
    "image": "heroes/hanzo.png"
  },
  {
    "id": "hazard",
    "name": "骇灾",
    "english": "Hazard",
    "role": "tank",
    "image": "heroes/hazard.png"
  },
  {
    "id": "illari",
    "name": "伊拉锐",
    "english": "Illari",
    "role": "support",
    "image": "heroes/illari.png"
  },
  {
    "id": "jetpack-cat",
    "name": "飞天猫",
    "english": "Jetpack Cat",
    "role": "support",
    "image": "heroes/jetpack-cat.png"
  },
  {
    "id": "junker-queen",
    "name": "渣客女王",
    "english": "Junker Queen",
    "role": "tank",
    "image": "heroes/junker-queen.png"
  },
  {
    "id": "junkrat",
    "name": "狂鼠",
    "english": "Junkrat",
    "role": "damage",
    "image": "heroes/junkrat.png"
  },
  {
    "id": "juno",
    "name": "朱诺",
    "english": "Juno",
    "role": "support",
    "image": "heroes/juno.png"
  },
  {
    "id": "kiriko",
    "name": "雾子",
    "english": "Kiriko",
    "role": "support",
    "image": "heroes/kiriko.png"
  },
  {
    "id": "lifeweaver",
    "name": "生命之梭",
    "english": "Lifeweaver",
    "role": "support",
    "image": "heroes/lifeweaver.png"
  },
  {
    "id": "lucio",
    "name": "卢西奥",
    "english": "Lúcio",
    "role": "support",
    "image": "heroes/lucio.png"
  },
  {
    "id": "mauga",
    "name": "毛加",
    "english": "Mauga",
    "role": "tank",
    "image": "heroes/mauga.png"
  },
  {
    "id": "mei",
    "name": "美",
    "english": "Mei",
    "role": "damage",
    "image": "heroes/mei.png"
  },
  {
    "id": "mercy",
    "name": "天使",
    "english": "Mercy",
    "role": "support",
    "image": "heroes/mercy.png"
  },
  {
    "id": "mizuki",
    "name": "瑞稀",
    "english": "Mizuki",
    "role": "support",
    "image": "heroes/mizuki.png"
  },
  {
    "id": "moira",
    "name": "莫伊拉",
    "english": "Moira",
    "role": "support",
    "image": "heroes/moira.png"
  },
  {
    "id": "orisa",
    "name": "奥丽莎",
    "english": "Orisa",
    "role": "tank",
    "image": "heroes/orisa.png"
  },
  {
    "id": "pharah",
    "name": "法老之鹰",
    "english": "Pharah",
    "role": "damage",
    "image": "heroes/pharah.png"
  },
  {
    "id": "ramattra",
    "name": "拉玛刹",
    "english": "Ramattra",
    "role": "tank",
    "image": "heroes/ramattra.png"
  },
  {
    "id": "reaper",
    "name": "死神",
    "english": "Reaper",
    "role": "damage",
    "image": "heroes/reaper.png"
  },
  {
    "id": "reinhardt",
    "name": "莱因哈特",
    "english": "Reinhardt",
    "role": "tank",
    "image": "heroes/reinhardt.png"
  },
  {
    "id": "roadhog",
    "name": "路霸",
    "english": "Roadhog",
    "role": "tank",
    "image": "heroes/roadhog.png"
  },
  {
    "id": "shion",
    "name": "死怨",
    "english": "Shion",
    "role": "damage",
    "image": "heroes/shion.png"
  },
  {
    "id": "sierra",
    "name": "西拉",
    "english": "Sierra",
    "role": "damage",
    "image": "heroes/sierra.png"
  },
  {
    "id": "sigma",
    "name": "西格玛",
    "english": "Sigma",
    "role": "tank",
    "image": "heroes/sigma.png"
  },
  {
    "id": "sojourn",
    "name": "索杰恩",
    "english": "Sojourn",
    "role": "damage",
    "image": "heroes/sojourn.png"
  },
  {
    "id": "soldier-76",
    "name": "士兵：76",
    "english": "Soldier: 76",
    "role": "damage",
    "image": "heroes/soldier-76.png"
  },
  {
    "id": "sombra",
    "name": "黑影",
    "english": "Sombra",
    "role": "support",
    "image": "heroes/sombra.png"
  },
  {
    "id": "symmetra",
    "name": "秩序之光",
    "english": "Symmetra",
    "role": "damage",
    "image": "heroes/symmetra.png"
  },
  {
    "id": "torbjorn",
    "name": "托比昂",
    "english": "Torbjörn",
    "role": "damage",
    "image": "heroes/torbjorn.png"
  },
  {
    "id": "tracer",
    "name": "猎空",
    "english": "Tracer",
    "role": "damage",
    "image": "heroes/tracer.png"
  },
  {
    "id": "vendetta",
    "name": "斩仇",
    "english": "Vendetta",
    "role": "damage",
    "image": "heroes/vendetta.png"
  },
  {
    "id": "venture",
    "name": "探奇",
    "english": "Venture",
    "role": "damage",
    "image": "heroes/venture.png"
  },
  {
    "id": "widowmaker",
    "name": "黑百合",
    "english": "Widowmaker",
    "role": "damage",
    "image": "heroes/widowmaker.png"
  },
  {
    "id": "winston",
    "name": "温斯顿",
    "english": "Winston",
    "role": "tank",
    "image": "heroes/winston.png"
  },
  {
    "id": "wrecking-ball",
    "name": "破坏球",
    "english": "Wrecking Ball",
    "role": "tank",
    "image": "heroes/wrecking-ball.png"
  },
  {
    "id": "wuyang",
    "name": "无漾",
    "english": "Wuyang",
    "role": "support",
    "image": "heroes/wuyang.png"
  },
  {
    "id": "zarya",
    "name": "查莉娅",
    "english": "Zarya",
    "role": "tank",
    "image": "heroes/zarya.png"
  },
  {
    "id": "zenyatta",
    "name": "禅雅塔",
    "english": "Zenyatta",
    "role": "support",
    "image": "heroes/zenyatta.png"
  }
];
