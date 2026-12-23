import { PluginSettingTab, Setting, type App } from "obsidian";
import type WorkbenchPlugin from "./main";
import { PHONES } from "./settings";
import { THEMES, withTheme } from "./themes";

export class WorkbenchSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly workbench: WorkbenchPlugin) {
    super(app, workbench);
  }

  private change(update: () => void, renderBody = false): void {
    update();
    this.workbench.saveSoon();
    this.workbench.attempt("更新预览", () => this.workbench.refreshViews(renderBody));
  }

  display(): void {
    const { containerEl: el, workbench: p } = this;
    el.empty();
    new Setting(el)
      .setName("工作台")
      .setDesc("选项与工作台同步；标题、作者和摘要在工作台内按笔记保存。")
      .addButton((b) => b.setButtonText("打开工作台").setCta().onClick(() => p.attempt("打开工作台", async () => void (await p.open()))));

    new Setting(el).setName("正文排版").setHeading();
    new Setting(el)
      .setName("排版样式")
      .setDesc("切换样式时，点色、字号和行距回到该款默认。")
      .addDropdown((d) => {
        for (const t of THEMES) d.addOption(t.id, t.name);
        d.setValue(p.options.theme).onChange((value) => {
          this.change(() => (p.options = withTheme(p.options, value)), true);
          this.display();
        });
      });
    new Setting(el).setName("阅读配色").addDropdown((d) =>
      d.addOption("adaptive", "明暗自适应 · 推荐").addOption("fixed", "固定浅色底").setValue(p.options.appearance)
        .onChange((value) => this.change(() => (p.options.appearance = value === "fixed" ? "fixed" : "adaptive"), true)));
    new Setting(el).setName("点色").setDesc("用于部分章节和细线，正文跟随阅读环境的文字颜色。").addColorPicker((c) =>
      c.setValue(p.options.color).onChange((value) => this.change(() => (p.options.color = value), true)));
    new Setting(el).setName("正文字号").addSlider((s) =>
      s.setLimits(12, 24, 1).setValue(p.options.fontSize).onChange((value) => this.change(() => (p.options.fontSize = value), true)));
    new Setting(el).setName("正文行距").addSlider((s) =>
      s.setLimits(1.3, 2.5, 0.05).setValue(p.options.lineHeight).onChange((value) => this.change(() => (p.options.lineHeight = value), true)));

    new Setting(el).setName("图片与链接").setHeading();
    new Setting(el).setName("自动压缩大图").setDesc("超过 1.5MB 的图片，复制时缩到长边 1920 以内。原图不变。").addToggle((t) =>
      t.setValue(p.options.compressImages).onChange((value) => this.change(() => (p.options.compressImages = value), true)));
    new Setting(el).setName("显示图注").setDesc("把图片的说明文字显示在图片下方，例如 ![[图片.png|说明]]。").addToggle((t) =>
      t.setValue(p.options.captions).onChange((value) => this.change(() => (p.options.captions = value), true)));
    new Setting(el).setName("外部链接列在文末").setDesc("公众号正文里的外部链接通常点不开，开启后网址会编号列在文章末尾。").addToggle((t) =>
      t.setValue(p.options.linkNotes).onChange((value) => this.change(() => (p.options.linkNotes = value), true)));

    new Setting(el).setName("阅读预览").setHeading();
    new Setting(el).setName("预览设备").addDropdown((d) =>
      d.addOption("phone", "手机").addOption("desktop", "桌面").setValue(p.previewSettings.device)
        .onChange((value) => this.change(() => (p.previewSettings.device = value === "desktop" ? "desktop" : "phone"))));
    new Setting(el).setName("手机屏幕").addDropdown((d) => {
      for (const [w, h] of Object.entries(PHONES)) d.addOption(w, `${w} × ${h}`);
      d.setValue(String(p.previewSettings.phoneWidth)).onChange((value) => this.change(() => (p.previewSettings.phoneWidth = Number(value))));
    });
    new Setting(el).setName("预览缩放").addDropdown((d) =>
      d.addOption("fit", "适应窗口").addOption("actual", "100% 实际尺寸").setValue(p.previewSettings.zoom)
        .onChange((value) => this.change(() => (p.previewSettings.zoom = value === "actual" ? "actual" : "fit"))));
    new Setting(el).setName("公众号名称").setDesc("只显示在本地预览里，不进入正文，也不连接公众号。").addText((t) =>
      t.setPlaceholder("公众号名称").setValue(p.previewSettings.accountName)
        .onChange((value) => this.change(() => (p.previewSettings.accountName = value.slice(0, 40)))));
  }
}
