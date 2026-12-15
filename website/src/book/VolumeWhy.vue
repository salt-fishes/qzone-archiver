<script setup>
/** 卷一 · 缘起：编辑体双栏 + 说说样张 + 引文 */
</script>

<template>
  <section
    id="vol-1"
    class="section vol"
  >
    <div class="book">
      <div class="chapter">
        <div class="chapter__num">
          <span class="chapter__han">壹</span>
          <span class="mono mono--muted chapter__vol">VOL. I</span>
        </div>

        <div>
          <p class="mono chapter__eyebrow">
            <span class="mark" />卷一 · 缘起
          </p>
          <h2 class="chapter__title">
            空间还在，记忆会先一步变灰
          </h2>
          <p class="chapter__lede">
            QQ 空间承载过很多人的青春，但它终究是一个会改版、会关停、会被遗忘的线上服务。入口一个一个消失，链接一条一条失效。
          </p>
        </div>
      </div>

      <!-- 双线：全页第 2 处 -->
      <hr class="rule-double chapter__rule">

      <div class="vol__body">
        <div class="vol__text">
          <p>
            <span class="dropcap">十</span>几年前，你在课间用手机发过一条说说，配了一张模糊的教室照片。你可能早就忘了它，但空间记得——直到某一天，它不记得了。
          </p>
          <p>
            换号、注销、忘记密码；相册改版、图片 CDN 清档、服务关停。记忆本身没有消失，消失的是打开它的那扇门。
          </p>
          <p>
            所以我们做了一个只做一件事的工具：把属于你的那部分，原样搬回你自己的硬盘——说说、日志、日记、相册、视频、留言、好友、收藏、分享、访客，一共十类。
          </p>
          <p class="vol__sig mono mono--muted">
            —— 编者
          </p>
        </div>

        <figure class="fossil">
          <div class="fossil__card">
            <div class="fossil__meta">
              <span class="mono mono--muted">二〇一〇年七月 · 20:41</span>
              <span class="mono mono--muted">№ 0001</span>
            </div>
            <p class="fossil__text">
              今天毕业了。<br>
              以后大概不会再有这样的夏天。
            </p>
            <div class="fossil__foot">
              <span class="mono mono--muted">♡ 12</span>
              <span class="mono mono--muted">评论 3</span>
              <span class="mono mono--muted">转发 1</span>
            </div>
            <span class="fossil__stamp mono">链接已失效</span>
          </div>
          <figcaption class="fossil__cap mono mono--muted">
            示例排版 · 依据真实说说结构重排，非截图
          </figcaption>
        </figure>
      </div>

      <blockquote class="pull">
        备份不是备份数据，<br>
        是给记忆留一条不依赖任何公司的后路。
      </blockquote>
    </div>
  </section>
</template>

<style scoped>
.vol__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 400px;
  gap: 64px;
  align-items: start;
}

.vol__text p {
  margin: 0 0 18px;
  font-size: 13.5px;
  line-height: 2.05;
}

/* 首字下沉 */
.dropcap {
  float: left;
  margin: 2px 8px 0 0;
  font-size: 42px;
  line-height: 0.88;
  font-weight: 700;
}

.vol__sig {
  margin-top: 26px;
  text-align: right;
}

/* 说说样张 */
.fossil {
  margin: 4px 0 0;
  transform: rotate(-0.8deg);
}

.fossil__card {
  position: relative;
  padding: 18px 20px 16px;
  border: 1px solid var(--ink);
  border-radius: 2px;
  background: var(--paper-raised);
}

.fossil__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px dotted var(--ink-muted);
}

.fossil__text {
  margin: 16px 0 18px;
  font-size: 17px;
  line-height: 1.95;
}

.fossil__foot {
  display: flex;
  gap: 18px;
  padding-top: 12px;
  border-top: 1px dotted var(--ink-muted);
}

.fossil__stamp {
  position: absolute;
  right: -12px;
  bottom: 28px;
  padding: 4px 9px;
  border: 1px solid var(--vermilion);
  border-radius: 2px;
  background: var(--paper-raised);
  color: var(--vermilion);
  font-size: 9px;
  letter-spacing: 0.16em;
  transform: rotate(-6deg);
}

.fossil__cap {
  margin: 14px 0 0;
  font-size: 9px;
  text-align: right;
}

/* 引文 */
.pull {
  max-width: 760px;
  margin: 56px 0 0;
  padding: 6px 0 6px 24px;
  border-left: 2px solid var(--vermilion);
  font-size: clamp(18px, 2.2vw, 24px);
  font-weight: 600;
  line-height: 1.7;
}

@media (max-width: 980px) {
  .vol__body {
    grid-template-columns: 1fr;
    gap: 40px;
  }

  .fossil {
    max-width: 440px;
  }
}
</style>
