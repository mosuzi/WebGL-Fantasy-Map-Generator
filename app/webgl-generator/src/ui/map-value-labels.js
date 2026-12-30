// 只转换已知领域枚举的显示文本。导出、选择值和旧地图中的自定义文字仍保留原值。
function labels(table, fallback = "无") {
  return value => Object.hasOwn(table, value) ? table[value] : value || fallback;
}

export const lakeTypeLabel = labels({
  lake: "湖泊", fresh: "淡水湖", freshwater: "淡水湖", frozen: "冻湖", salt: "盐湖",
  lava: "熔岩湖", dry: "干湖", sinkhole: "陷穴湖"
}, "湖泊");

export const featureTypeLabel = labels({island: "陆地", ocean: "海洋", lake: "湖泊", unknown: "未知"}, "未知");
export const featureGroupLabel = labels({
  continent: "大陆", island: "岛屿", isle: "小岛", lake_island: "湖中岛", ocean: "大洋",
  sea: "海", gulf: "湾", freshwater: "淡水湖", fresh: "淡水湖", salt: "盐湖", frozen: "冻湖",
  lava: "熔岩湖", dry: "干湖", sinkhole: "陷穴湖", none: "未分组"
}, "未分组");
export const currentTemperatureLabel = labels({warm: "暖流", cold: "寒流", neutral: "中性漂流"}, "中性漂流");
export const hemisphereLabel = labels({north: "北半球", south: "南半球", equatorial: "赤道附近"}, "赤道附近");
export const circulationLabel = labels({clockwise: "顺时针", counterclockwise: "逆时针"}, "顺时针");

export const religionTypeLabel = labels({
  Folk: "民间信仰", Organized: "组织宗教", Cult: "教派", Heresy: "异端", Generic: "通用"
});
export const religionScopeLabel = labels({culture: "本文化", state: "本国", global: "全图", none: "无"});
export const routeTypeLabel = labels({road: "道路", trail: "小径", searoute: "海路", route: "路线"}, "路线");
export const routeLevelLabel = labels({primary: "主要", secondary: "次要", minor: "支线", trail: "小径", road: "道路", searoute: "海路", none: "无"});
export const namebaseKindLabel = labels({
  generic: "通用", "state-root": "国家根名", "state-form": "国家形制", "province-form": "政区形制",
  place: "城镇地名", "place-part": "地名词素", hydro: "水系", province: "政区名称", suffix: "后缀",
  culture: "文化", religion: "宗教"
});
export const zoneCategoryLabel = labels({natural: "自然", event: "事件", custom: "自定义"});
export const zonePatternLabel = labels({diagonal: "斜线", cross: "交叉线", dots: "圆点阵列"});

export const cultureTypeLabel = labels({
  Generic: "通用", Nomadic: "游牧", Highland: "高地", Lake: "湖泽", Naval: "海洋",
  River: "河流", Hunting: "林猎", Desert: "沙漠"
}, "通用");
export const cultureNameStyleLabel = labels({
  default: "默认", oriental: "东方", european: "欧陆", European: "欧陆",
  english: "英伦", antique: "古典", highFantasy: "高幻想", darkFantasy: "暗黑幻想"
}, "默认");
