// 退役湖泊保留编号、名称和历史水文信息供旧档和备注追溯，不再参与当前水系。
export function isActiveLake(feature) {
  return feature?.type === "lake" && !feature.removed && !feature.tombstone;
}
