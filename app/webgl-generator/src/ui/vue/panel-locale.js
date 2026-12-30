import {provideGlobalConfig} from "element-plus/es";
import zhCn from "element-plus/es/locale/lang/zh-cn";

// 各窗口是独立 Vue 应用，弹出菜单和数字按钮也需继承相同语言。
export function installPanelLocale(app) {
  provideGlobalConfig({locale: zhCn}, app);
}
