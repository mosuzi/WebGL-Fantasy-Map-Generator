import assert from "node:assert/strict";

// 使用与云端导入回归相同的本地会话协议，仅提供文件列表。测试页不接触真实云盘。
export async function prepareCloudListFixture(page, origin) {
  const dropbox = {appKey: "layout-fixture", redirectUri: origin + "/oauth/dropbox/callback"};
  const googleDrive = {clientId: "layout-fixture", folderPath: "/"};
  await page.addInitScript(({origin, dropbox, googleDrive}) => {
    if (location.origin !== origin) return;
    const add = (provider, fields) => sessionStorage.setItem("fmg-cloud-session:v1:" + provider, JSON.stringify({
      version: 1, provider, accessToken: "layout-local", expiresAt: Date.now() + 3600000,
      fingerprint: JSON.stringify([1, provider, origin, ...fields])
    }));
    add("dropbox", [dropbox.appKey, dropbox.redirectUri, "files.metadata.read", "files.content.read", "files.content.write"]);
    add("google-drive", [googleDrive.clientId, googleDrive.folderPath, "https://www.googleapis.com/auth/drive.file"]);
  }, {origin, dropbox, googleDrive});
  const names = ["松渡.webfmg", "存档名称与地图信息分别排版的超长文件名测试-1234567890.webfmg"];
  const modifiedAt = "2026-08-06T03:04:05.000Z";
  await page.route("**/cloud-provider-config.js", route => route.fulfill({
    contentType: "application/javascript", body: "globalThis.__FMG_CLOUD_PROVIDER_CONFIG__=" + JSON.stringify({version: 1, providers: {dropbox, googleDrive}})
  }));
  await page.route("https://**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === "https://api.dropboxapi.com" && url.pathname === "/2/files/list_folder") {
      return route.fulfill({json: {entries: names.map(name => ({
        ".tag": "file", id: "db-" + name, name, path_lower: "/" + name, path_display: "/" + name,
        rev: "1", size: 12345678, server_modified: modifiedAt
      })), has_more: false}});
    }
    if (url.origin === "https://www.googleapis.com" && url.pathname === "/drive/v3/files" && route.request().method() === "GET") {
      return route.fulfill({json: {files: names.map(name => ({
        id: "g-" + name, name, size: "12345678", modifiedTime: modifiedAt, version: "1", parents: ["root"]
      }))}});
    }
    return route.abort();
  });
}

export async function inspectCloudFileSelection(page, capture) {
  const panel = page.locator(".cloud-storage-panel:visible");
  const refresh = panel.getByRole("button", {name: "刷新列表", exact: true});
  for (const provider of ["Dropbox", "Google Drive"]) {
    const tab = panel.getByRole("tab", {name: provider, exact: true});
    if (await tab.getAttribute("aria-selected") !== "true") await tab.click();
    await refresh.click();
    await panel.locator(".cloud-storage-file").nth(1).waitFor();
    assert.equal(await panel.locator(".cloud-storage-file").count(), 2);
    const file = panel.locator(".cloud-storage-file").filter({hasText: "超长文件名"});
    await file.click();
    assert.equal(await file.getAttribute("aria-pressed"), "true");
    assert.equal(await panel.locator('.cloud-storage-file[aria-pressed="true"]').count(), 1);
    for (const name of ["从云端导入所选地图", "覆盖所选文件"]) {
      assert.ok(await panel.getByRole("button", {name, exact: true}).isEnabled());
    }
    await capture("cloudStorage-" + provider + "-文件选中");
  }
}

// 高度面板没有对象表。通过画布涂选实际陆地，确认平滑按钮和清除动作。
export async function inspectHeightSelection(page, capture) {
  const panel = page.locator('[data-panel-id="height-panel"]:visible');
  const button = name => panel.getByRole("button", {name, exact: true});
  await button("启用高度编辑").click();
  await button("涂选平滑范围").click();
  await capture("height-涂选工具");
  const target = await page.evaluate(() => {
    const {map, renderer: r} = window.__webglGeneratorApp;
    const rect = r.canvas.getBoundingClientRect();
    for (let y = rect.top + 70; y < rect.bottom - 15; y += 15) {
      for (let x = rect.left + 20; x < rect.right - 20; x += 18) {
        if (document.elementFromPoint(x, y) !== r.canvas) continue;
        const cell = r.pickCellClientPoint(x, y)?.gridCell;
        if (map.grid.cells.h[cell] >= 20) return {x, y};
      }
    }
    return null;
  });
  assert.ok(target, "高度面板外必须有可拾取的陆格");
  await page.mouse.click(target.x, target.y);
  await panel.locator(".height-player-smoothing").getByText(/已选 [1-9]\d* 处陆地/).waitFor();
  assert.ok(await button("执行范围平滑").isEnabled());
  await capture("height-平滑范围选中");
  await button("清除平滑范围").click();
  assert.ok(await button("执行范围平滑").isDisabled());
  await button("停止高度编辑").click();
}
