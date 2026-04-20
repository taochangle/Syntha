import { chromium, Page } from "playwright";
import path from "path";
import fs from "fs";

export class SocialPublisher {
  private sessionDir: string;

  constructor() {
    // 动态适配路径，从环境变量读取
    this.sessionDir = path.join(process.env.ASSETS_DIR || "./assets", "sessions");
    if (!fs.existsSync(this.sessionDir)) fs.mkdirSync(this.sessionDir, { recursive: true });
  }

  private getSessionPath(platform: string) {
    return path.join(this.sessionDir, `${platform}_state.json`);
  }

  async publish(platform: string, videoPath: string, content: string, onProgress: (msg: string) => void) {
    const sessionPath = this.getSessionPath(platform);
    if (!fs.existsSync(sessionPath)) {
      throw new Error(`Session not found for ${platform}. Please login first.`);
    }

    const browser = await chromium.launch({ headless: false }); // 方便本地观察
    const context = await browser.newContext({ storageState: sessionPath });
    const page = await context.newPage();

    try {
      if (platform === "douyin") {
        await this.publishToDouyin(page, videoPath, content, onProgress);
      } else if (platform === "xiaohongshu") {
        await this.publishToXHS(page, videoPath, content, onProgress);
      }
      return { success: true };
    } catch (e) {
      console.error(`Publish to ${platform} failed:`, e);
      throw e;
    } finally {
      await browser.close();
    }
  }

  private async publishToDouyin(page: Page, videoPath: string, content: string, onProgress: (msg: string) => void) {
    onProgress("Opening Douyin Creator Center...");
    await page.goto("https://creator.douyin.com/creator-micro/content/upload");

    onProgress("Uploading video file...");
    const fileInput = await page.waitForSelector('input[type="file"]');
    await fileInput.setInputFiles(videoPath);

    onProgress("Waiting for upload to complete...");
    await page.waitForSelector('button:has-text("发布")', { timeout: 300000 });

    onProgress("Filling description...");
    const editor = await page.waitForSelector('.zone-container .ace-line');
    await editor.click();
    await page.keyboard.type(content);

    onProgress("Finalizing post...");
    const publishBtn = await page.locator('button:has-text("发布")').last();
    await publishBtn.click();
    onProgress("Douyin Publish Success!");
  }

  private async publishToXHS(page: Page, videoPath: string, content: string, onProgress: (msg: string) => void) {
    onProgress("Opening Xiaohongshu Creator Center...");
    await page.goto("https://creator.xiaohongshu.com/publish/publish?from=tab_switch&target=video");

    onProgress("Uploading video to XHS...");
    const fileInput = await page.waitForSelector('input[type="file"]');
    await fileInput.setInputFiles(videoPath);

    onProgress("Filling title and description...");
    await page.getByPlaceholder('填写标题').fill(content.slice(0, 20));
    const editor = await page.waitForSelector('.editor-content p');
    await editor.click();
    await page.keyboard.type(content);

    onProgress("XHS Publish Ready...");
    await page.locator('button:has-text("发布")').first().click();
    onProgress("XHS Publish Success!");
  }
}
