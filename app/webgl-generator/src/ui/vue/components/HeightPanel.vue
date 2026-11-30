<template>
  <UiMetricGrid :metrics="visibleSummaryMetrics" class-name="height-panel-summary" />

  <UiStateBanner
    v-if="state.derivedStaleSystems?.length"
    class="height-derived-banner"
    :class="{'is-debug': debugEnabled}"
    kind="stale"
    title="地图内容待更新"
    :message="debugEnabled ? '按依赖分步重建。' : '完成后统一更新。'"
    :action-label="debugEnabled ? '重建世界内容' : ''"
    :secondary-action-label="debugEnabled ? '重建地貌与聚落' : ''"
    @action="regenerateFromBanner"
    @secondary-action="callbacks.onRegenerateBase?.()"
  />

  <UiStateBanner
    v-if="debugEnabled && activePreviewState"
    kind="preview"
    :title="activePreviewState.title"
    :message="activePreviewState.message"
    action-label="退出预览"
    @action="callbacks.onPreviewCancel?.()"
  />

  <UiButton
    v-if="!debugEnabled"
    class="height-player-rebuild-action"
    variant="secondary"
    :disabled="!state.derivedStaleSystems?.length"
    :title="state.derivedStaleSystems?.length ? '更新改动区域及受影响的图层' : '当前地图内容已与高度同步'"
    @click="regenerateFromBanner"
  >
    完成编辑并更新地图
  </UiButton>

  <UiButton
    :variant="state.active ? 'primary' : 'secondary'"
    :active="state.active"
    :aria-pressed="state.active ? 'true' : 'false'"
    @click="setActive(!state.active)"
  >
    {{ state.active ? "停止高度编辑" : "启用高度编辑" }}
  </UiButton>

  <div v-if="debugEnabled" class="segmented height-action-group" role="group" aria-label="高度编辑动作">
    <button
      v-for="action in visibleActions"
      :key="action.value"
      type="button"
      :class="{active: state.action === action.value}"
      :aria-pressed="state.action === action.value ? 'true' : 'false'"
      :data-mode="action.value"
      @click="selectHeightAction(action.value)"
    >
      {{ action.label }}
    </button>
  </div>
  <div v-if="!debugEnabled" class="segmented height-player-falloff-mode" role="group" aria-label="高度画笔强度模式">
    <button type="button" :class="{active: state.falloff}" :aria-pressed="state.falloff ? 'true' : 'false'" @click="setFalloff(true)">柔和渐弱</button>
    <button type="button" :class="{active: !state.falloff}" :aria-pressed="!state.falloff ? 'true' : 'false'" @click="setFalloff(false)">范围均匀</button>
  </div>
  <div v-if="!debugEnabled" class="height-player-tool-row" role="toolbar" aria-label="高度画笔工具">
    <ElButton
      v-for="action in playerActions"
      :key="action.value"
      class="ui-icon-action height-player-tool-button"
      :class="{active: !isPlayerSmoothingSelection && state.action === action.value}"
      :title="action.label"
      :aria-label="action.label"
      :aria-pressed="!isPlayerSmoothingSelection && state.action === action.value ? 'true' : 'false'"
      circle
      @click="selectHeightAction(action.value)"
    >
      <ElIcon><component :is="action.icon" /></ElIcon>
    </ElButton>
    <ElButton
      class="ui-icon-action height-player-tool-button"
      :class="{active: isPlayerSmoothingSelection}"
      :disabled="!state.active"
      title="涂选平滑范围"
      aria-label="涂选平滑范围"
      :aria-pressed="isPlayerSmoothingSelection ? 'true' : 'false'"
      circle
      @click="togglePlayerSmoothingSelection"
    >
      <ElIcon><Brush /></ElIcon>
    </ElButton>
    <span class="height-player-tool-state" aria-live="polite">{{ currentPlayerToolLabel }}</span>
  </div>
  <p v-if="!debugEnabled && state.action === 'level'" class="height-action-help">按下时读取首个落点高度，并在这一笔拖动结束前应用到全部划过区域。</p>
  <p v-else-if="debugEnabled && state.action === 'flatten'" class="height-action-help">以每次落笔起点高度为目标，拖动时逐步整平范围内地形。</p>
  <p v-else-if="debugEnabled && state.action === 'disrupt'" class="height-action-help">按强度生成稳定的局部起伏，同一笔划连续拖动时会继续塑造崎岖地形。</p>
  <p v-else-if="debugEnabled && state.action === 'fill'" class="height-action-help">单击等高陆地区域或封闭水域，按边缘距离生成中心更高的锥形地貌。</p>
  <p v-else-if="debugEnabled && state.action === 'line'" class="height-action-help">依次单击起点和终点，以正增量生成山脊、负增量生成沟槽。</p>
  <p v-if="debugEnabled && state.action === 'fill' && state.fillPreview" class="height-fill-preview" :class="{valid: state.fillPreview.valid}" aria-live="polite">
    {{ state.fillPreview.notice }}
  </p>
  <p v-if="state.lastNotice" class="height-action-notice" aria-live="polite">{{ visibleLastNotice }}</p>

  <p v-if="debugEnabled" class="height-control-label">作用范围</p>
  <div v-if="debugEnabled" class="segmented height-scope-group" role="group" aria-label="高度笔刷作用范围">
    <button
      v-for="scope in scopes"
      :key="scope.value"
      type="button"
      :class="{active: state.scope === scope.value}"
      :aria-pressed="state.scope === scope.value ? 'true' : 'false'"
      :data-mode="scope.value"
      @click="setScope(scope.value)"
    >
      {{ scope.label }}
    </button>
  </div>

  <UiSwitchField v-if="!debugEnabled" label="影响海底" field-class="height-check-row" compact-hit-area :checked="state.affectSeafloor" @change="setAffectSeafloor" />
  <p v-if="!debugEnabled && state.affectSeafloor" class="height-action-help">画笔会同时作用于陆地和海底，并允许高度跨越海平面改变海陆分界。</p>

  <UiSliderField v-if="!debugEnabled || (state.action !== 'fill' && state.action !== 'line')" :label="isPlayerSmoothingSelection ? '选区画笔大小' : '画笔大小'" :model-value="isPlayerSmoothingSelection ? state.terrainSelectionRadius : state.radius" :min="heightRadius.min" :max="heightRadius.max" :step="heightRadius.step" @input="setRadius" />
  <UiSliderField v-if="!debugEnabled || state.action !== 'line'" :label="brushValueLabel" :model-value="brushValue" :min="brushValueRange.min" :max="brushValueRange.max" :step="1" @input="setBrushValue" />
  <UiSliderField v-if="debugEnabled && state.action === 'fill'" label="高度容差" :model-value="state.fillTolerance" :min="0" :max="12" :step="1" @input="setFillTolerance" />
  <UiSliderField v-if="debugEnabled && state.action === 'line'" label="线宽" :model-value="state.lineWidth" :min="heightRadius.min" :max="heightRadius.max" :step="heightRadius.step" @input="setLineWidth" />
  <UiSliderField v-if="debugEnabled && state.action === 'line'" label="线段增量" :model-value="state.linePower" :min="HEIGHT_BRUSH_STRENGTH.linePower.min" :max="HEIGHT_BRUSH_STRENGTH.linePower.max" :step="1" @input="setLinePower" />

  <UiSwitchField v-if="debugEnabled && state.action !== 'fill'" label="中心衰减" field-class="height-check-row" :checked="state.falloff" @change="setFalloff" />

  <section v-if="!debugEnabled" class="height-player-smoothing" aria-labelledby="height-player-smoothing-title">
    <div class="height-transform-heading">
      <strong id="height-player-smoothing-title">平滑所选范围</strong>
      <span>{{ playerSmoothingSelectionLabel }}</span>
    </div>
    <div class="height-player-operation-toolbar" role="toolbar" aria-label="平滑范围操作">
      <ElButton
        class="ui-icon-action"
        :disabled="!state.terrainSelection?.valid && !isPlayerSmoothingSelection"
        title="清除平滑范围"
        aria-label="清除平滑范围"
        circle
        @click="callbacks.onTerrainSelectionClear?.()"
      ><ElIcon><Delete /></ElIcon></ElButton>
      <ElButton
        class="ui-icon-action"
        :disabled="!state.active || !state.terrainSelection?.valid"
        title="执行范围平滑"
        aria-label="执行范围平滑"
        circle
        @click="callbacks.onTerrainSelectionSmooth?.()"
      ><ElIcon><MagicStick /></ElIcon></ElButton>
    </div>
    <UiSliderField label="平滑度" :model-value="state.selectionSmoothness" :min="0" :max="1" :step="0.01" @input="setSelectionSmoothness" />
    <p class="height-action-help">0 只柔化边缘；数值越高，范围内越平缓。不会改变海陆分界。</p>
  </section>

  <details class="height-player-smoothing height-seafloor-reset">
    <summary class="height-transform-heading">
      <strong id="height-seafloor-reset-title">重设海底</strong>
      <span>保持当前陆地与湖泊</span>
    </summary>
    <div class="height-player-operation-toolbar" role="toolbar" aria-label="重设海底操作">
      <ElButton class="ui-icon-action" title="预览新海底" aria-label="预览新海底" circle @click="callbacks.onSeafloorResetPreview?.()"><ElIcon><View /></ElIcon></ElButton>
      <ElButton class="ui-icon-action" :disabled="!state.seafloorResetPreview?.valid" title="应用重设海底" aria-label="应用重设海底" circle @click="callbacks.onSeafloorResetApply?.()"><ElIcon><Select /></ElIcon></ElButton>
    </div>
    <p v-if="state.seafloorResetPreview" class="height-transform-preview" :class="{valid: state.seafloorResetPreview.valid}" aria-live="polite">
      {{ state.seafloorResetPreview.notice }}
    </p>
    <p v-if="state.seafloorResetPreview?.valid" class="height-action-help">
      大陆架 {{ state.seafloorResetPreview.shelfCells }} · 陆坡 {{ state.seafloorResetPreview.slopeCells }} · 洋中脊 {{ state.seafloorResetPreview.ridgeCells }} · 海沟 {{ state.seafloorResetPreview.trenchCells }}
    </p>
    <p class="height-action-help">只改变开放海洋深度，不移动海岸或产生新的陆地；应用后会更新相关地图内容，并自动显示海底深浅。</p>
  </details>

  <div v-if="debugEnabled" class="height-expert-controls">
  <p class="height-control-label">全局微调</p>
  <div class="height-global-actions">
    <UiButton variant="secondary" :disabled="!state.active" @click="callbacks.onGlobalToolPreview?.('smooth')">预览全局平滑</UiButton>
    <UiButton variant="secondary" :disabled="!state.active" @click="callbacks.onGlobalToolPreview?.('disrupt')">预览全局扰动</UiButton>
  </div>
  <p v-if="state.globalToolPreview" class="height-transform-preview" :class="{valid: state.globalToolPreview.valid}" aria-live="polite">
    {{ state.globalToolPreview.notice }}
  </p>
  <div v-if="state.globalToolPreview?.valid" class="height-transform-legend" aria-label="全局高度工具地图预览图例">
    <span class="raised"><i></i>升高 {{ state.globalToolPreview.raisedCount }}</span>
    <span class="lowered"><i></i>降低 {{ state.globalToolPreview.loweredCount }}</span>
  </div>
  <p v-if="state.globalToolPreview?.rendererPreview" class="height-transform-gpu-stats">
    GPU 预览 {{ state.globalToolPreview.rendererPreview.cells }} cells / {{ state.globalToolPreview.rendererPreview.triangleCount }} triangles / {{ state.globalToolPreview.rendererPreview.buildMs }} ms
  </p>
  <UiButton class="height-global-apply" variant="secondary" :disabled="!state.active || !state.globalToolPreview?.valid" @click="callbacks.onGlobalToolApply?.()">应用全局预览</UiButton>
  <p class="height-action-help">预览与应用都作用于当前“全部 / 仅陆地 / 仅水域”范围。</p>
  </div>

  <section v-if="debugEnabled" class="height-transform-panel" aria-labelledby="height-selection-title">
    <div class="height-transform-heading">
      <strong id="height-selection-title">常用选区</strong>
      <span>锁定后可组合与羽化</span>
    </div>
    <UiSliderField input-id="height-transform-lower" label="高度下限" :model-value="state.transformLower" :min="0" :max="100" :step="1" @input="setTransformLower" />
    <UiSliderField input-id="height-transform-upper" label="高度上限" :model-value="state.transformUpper" :min="0" :max="100" :step="1" @input="setTransformUpper" />
    <UiSelectField
      label="选区构造"
      input-id="height-selection-source"
      class-name="height-transform-select"
      :model-value="state.terrainSelectionSource"
      :options="terrainSelectionSourceOptions"
      @update:model-value="setTerrainSelectionSource"
    />
    <UiSliderField
      v-if="state.terrainSelectionSource === 'cursor-circle' || state.terrainSelectionSource === 'paint'"
      input-id="height-selection-radius"
      :label="state.terrainSelectionSource === 'paint' ? '选区画笔大小' : '圆形半径'"
      :model-value="state.terrainSelectionRadius"
      :min="heightSelectionRadius.min"
      :max="heightSelectionRadius.max"
      :step="heightSelectionRadius.step"
      unit-label="地图单位"
      @input="setTerrainSelectionRadius"
    />
    <UiSliderField
      v-if="state.terrainSelectionSource === 'connected-height'"
      input-id="height-selection-tolerance"
      label="连通高度容差"
      :model-value="state.terrainSelectionTolerance"
      :min="0"
      :max="20"
      :step="1"
      @input="setTerrainSelectionTolerance"
    />
    <p v-if="state.terrainSelectionSource === 'cursor-circle'" class="height-action-help">把鼠标停在地图目标处，再返回面板执行选区组合；没有有效光标时使用当前画布中心，候选仍遵守作用范围。</p>
    <p v-else-if="state.terrainSelectionSource === 'rectangle'" class="height-action-help">先选择覆盖 / 并入 / 交集 / 排除，再在地图上依次单击矩形两个角。</p>
    <p v-else-if="state.terrainSelectionSource === 'connected-height'" class="height-action-help">先选择覆盖 / 并入 / 交集 / 排除，再在地图单击中心；沿共享边只扩张与起点高度差不超过容差的 cells。</p>
    <p v-else-if="state.terrainSelectionSource === 'paint'" class="height-action-help">先选择布尔动作，再在地图按住并拖动；拖动中预览黄色结果，抬手后提交。</p>
    <div class="height-terrain-selection">
      <p v-if="state.terrainSelection?.valid">
        <i class="height-terrain-selection-swatch"></i>已锁定 {{ state.terrainSelection.count }} cells / 高度 {{ state.terrainSelection.heightRange?.join('..') }}
        <span v-if="state.terrainSelection.source === 'cursor-circle'">/ 圆心 #{{ state.terrainSelection.centerCell }} / 半径 {{ state.terrainSelection.radius }}</span>
        <span v-else-if="state.terrainSelection.source === 'rectangle'">/ 矩形 {{ state.terrainSelection.width }} × {{ state.terrainSelection.height }}</span>
        <span v-else-if="state.terrainSelection.source === 'connected-height'">/ 中心 #{{ state.terrainSelection.centerCell }} / 高度 {{ state.terrainSelection.startHeight }}±{{ state.terrainSelection.tolerance }}</span>
        <span v-else-if="state.terrainSelection.source === 'paint'">/ 半径 {{ state.terrainSelection.radius }} / {{ state.terrainSelection.stampCount }} stamps</span>
        <span v-if="state.terrainSelection.feather?.rings">/ 羽化 {{ state.terrainSelection.feather.rings }} 圈 / 过渡 {{ state.terrainSelection.feather.featheredCount }} cells</span>
        <span v-if="state.terrainSelection.rendererSelection">/ GPU {{ state.terrainSelection.rendererSelection.triangleCount }} triangles / {{ state.terrainSelection.rendererSelection.buildMs }} ms</span>
        <span v-if="state.terrainSelection.rendererSelection?.featheredCells">/ 渐变 {{ state.terrainSelection.rendererSelection.featheredCells }} cells / 最低 {{ state.terrainSelection.rendererSelection.minWeight }}</span>
      </p>
      <p v-else>尚未锁定地形选区；锁定时使用当前作用范围和高度区间。</p>
      <p v-if="state.terrainSelection?.notice" class="height-action-help">{{ state.terrainSelection.notice }}</p>
      <div class="height-terrain-selection-actions">
        <UiButton variant="secondary" :disabled="!state.active" @click="callbacks.onTerrainSelectionLock?.(terrainSelectionRequest('replace'))">覆盖锁定</UiButton>
        <UiButton variant="secondary" :disabled="!state.active || !state.terrainSelection?.valid" @click="callbacks.onTerrainSelectionLock?.(terrainSelectionRequest('union'))">并入区间</UiButton>
        <UiButton variant="secondary" :disabled="!state.active || !state.terrainSelection?.valid" @click="callbacks.onTerrainSelectionLock?.(terrainSelectionRequest('intersect'))">保留交集</UiButton>
        <UiButton variant="secondary" :disabled="!state.active || !state.terrainSelection?.valid" @click="callbacks.onTerrainSelectionLock?.(terrainSelectionRequest('subtract'))">排除区间</UiButton>
        <UiButton class="height-terrain-selection-clear" variant="secondary" :disabled="!state.terrainSelection?.valid" @click="callbacks.onTerrainSelectionClear?.()">清除选区</UiButton>
      </div>
      <div class="height-terrain-selection-actions">
        <UiButton variant="secondary" :disabled="!state.terrainSelection?.valid" @click="callbacks.onTerrainSelectionTransform?.('grow')">扩展一圈</UiButton>
        <UiButton variant="secondary" :disabled="!state.terrainSelection?.valid" @click="callbacks.onTerrainSelectionTransform?.('shrink')">收缩一圈</UiButton>
        <UiButton variant="secondary" :disabled="!state.terrainSelection?.valid" @click="callbacks.onTerrainSelectionSave?.()">暂存当前</UiButton>
        <UiButton variant="secondary" :disabled="!state.terrainSelectionSaved?.valid" @click="callbacks.onTerrainSelectionRestore?.()">恢复暂存</UiButton>
        <UiButton variant="secondary" :disabled="!state.terrainSelectionSaved?.valid" @click="callbacks.onTerrainSelectionSavedClear?.()">删除暂存</UiButton>
      </div>
      <p class="height-action-help">扩展只沿共享边加入当前作用范围内的邻格；收缩为空时保留原选区。</p>
      <p v-if="state.terrainSelectionSaved?.valid" class="height-action-help">
        已暂存 {{ state.terrainSelectionSaved.count }} cells / 羽化 {{ state.terrainSelectionSaved.featherRings }} 圈；只对当前 grid 有效。
      </p>
      <p v-else class="height-action-help">暂无暂存选区；暂存不会写入浏览器偏好或地图文件。</p>
      <UiSliderField
        label="选区内缘羽化圈数"
        :model-value="state.terrainSelectionFeather"
        :min="0"
        :max="8"
        :step="1"
        @input="setTerrainSelectionFeather"
      />
      <p class="height-action-help">0 为硬边；增加圈数后，条件变换和全局工具从选区边界向内逐圈增强，黄色覆盖层同步显示强度。</p>
      <UiSwitchField
        v-if="state.terrainSelection?.valid"
        label="条件 / 全局工具仅作用于锁定选区"
        field-class="height-check-row"
        :checked="state.useTerrainSelection"
        @change="callbacks.onTerrainSelectionUseChange?.($event)"
      />
    </div>
  </section>

  <details v-if="debugEnabled" class="panel-advanced-section height-advanced-section">
    <summary>高级地形程序与条件变换</summary>
    <div class="panel-advanced-section-body">
  <section class="height-transform-panel" aria-labelledby="height-template-title">
    <div class="height-transform-heading">
      <strong id="height-template-title">选区地形模板</strong>
      <span>需要锁定选区</span>
    </div>
    <UiSelectField
      label="模板预设"
      input-id="height-terrain-template"
      class-name="height-transform-select"
      :model-value="state.terrainTemplateId"
      :options="terrainTemplateOptions"
      @update:model-value="setTerrainTemplateId"
    />
    <UiSliderField label="模板强度" :model-value="state.terrainTemplateIntensity" :min="0.1" :max="1" :step="0.05" @input="setTerrainTemplateIntensity" />
    <UiSliderField
      v-if="state.terrainTemplateId === 'plateau' || state.terrainTemplateId === 'basin'"
      label="目标高度"
      :model-value="state.terrainTemplateTargetHeight"
      :min="0"
      :max="100"
      :step="1"
      @input="setTerrainTemplateTargetHeight"
    />
    <UiSliderField
      v-else-if="state.terrainTemplateId === 'terraces'"
      label="阶地间隔"
      :model-value="state.terrainTemplateTerraceStep"
      :min="2"
      :max="25"
      :step="1"
      @input="setTerrainTemplateTerraceStep"
    />
    <UiSliderField
      v-else
      label="起伏幅度"
      :model-value="state.terrainTemplateAmplitude"
      :min="1"
      :max="30"
      :step="1"
      @input="setTerrainTemplateAmplitude"
    />
    <p class="height-action-help">模板始终作用于当前锁定选区，并消费选区羽化权重；破碎地形使用稳定 seed。</p>
    <p v-if="state.terrainTemplatePreview" class="height-transform-preview" :class="{valid: state.terrainTemplatePreview.valid}" aria-live="polite">
      {{ state.terrainTemplatePreview.notice }}
    </p>
    <div v-if="state.terrainTemplatePreview?.valid" class="height-transform-legend" aria-label="地形模板地图预览图例">
      <span class="raised"><i></i>升高 {{ state.terrainTemplatePreview.raisedCount }}</span>
      <span class="lowered"><i></i>降低 {{ state.terrainTemplatePreview.loweredCount }}</span>
    </div>
    <p v-if="state.terrainTemplatePreview?.rendererPreview" class="height-transform-gpu-stats">
      GPU 预览 {{ state.terrainTemplatePreview.rendererPreview.cells }} cells / {{ state.terrainTemplatePreview.rendererPreview.triangleCount }} triangles / {{ state.terrainTemplatePreview.rendererPreview.buildMs }} ms
    </p>
    <div class="height-transform-actions">
      <UiButton variant="secondary" :disabled="!state.active || !state.terrainSelection?.valid" @click="callbacks.onTerrainTemplatePreview?.()">预览模板</UiButton>
      <UiButton variant="secondary" :disabled="!state.active || !state.terrainTemplatePreview?.valid" @click="callbacks.onTerrainTemplateApply?.()">应用模板</UiButton>
    </div>
  </section>

  <section class="height-transform-panel" aria-labelledby="height-program-title">
    <div class="height-transform-heading">
      <strong id="height-program-title">多步骤地形模板</strong>
    </div>
    <UiSelectField
      label="模板程序"
      input-id="height-terrain-program"
      class-name="height-transform-select"
      :model-value="state.terrainProgramId"
      :options="state.terrainProgramOptions"
      @update:model-value="setTerrainProgramId"
    />
    <p class="height-action-help">内置程序按顺序读取上一步结果；Source 群岛会执行确定性纵横海峡，Mask 使用全图坐标，Invert 缺少规则行列时会明确拒绝。</p>
    <p v-if="state.terrainProgramPreview" class="height-transform-preview" :class="{valid: state.terrainProgramPreview.valid}" aria-live="polite">
      {{ state.terrainProgramPreview.notice }}
    </p>
    <ol v-if="state.terrainProgramPreview?.stepSummaries?.length" class="height-template-step-list">
      <li v-for="step in state.terrainProgramPreview.stepSummaries" :key="`${step.index}-${step.operation}`">
        {{ step.index + 1 }}. {{ step.label }}：{{ step.changeCount }} cells<span v-if="step.diagnostic">（{{ step.diagnostic.message }}）</span>
      </li>
    </ol>
    <div v-if="state.terrainProgramPreview?.valid" class="height-transform-legend" aria-label="多步骤地形模板地图预览图例">
      <span class="raised"><i></i>升高 {{ state.terrainProgramPreview.raisedCount }}</span>
      <span class="lowered"><i></i>降低 {{ state.terrainProgramPreview.loweredCount }}</span>
    </div>
    <p v-if="state.terrainProgramPreview?.rendererPreview" class="height-transform-gpu-stats">
      GPU 预览 {{ state.terrainProgramPreview.rendererPreview.cells }} cells / {{ state.terrainProgramPreview.rendererPreview.triangleCount }} triangles / {{ state.terrainProgramPreview.rendererPreview.buildMs }} ms
    </p>
    <div class="height-transform-actions">
      <UiButton variant="secondary" :disabled="!state.active || !state.terrainSelection?.valid" @click="callbacks.onTerrainProgramPreview?.()">预览程序</UiButton>
      <UiButton variant="secondary" :disabled="!state.active || !state.terrainProgramPreview?.valid" @click="callbacks.onTerrainProgramApply?.()">应用程序</UiButton>
    </div>
    <div class="height-template-composer">
      <label for="height-terrain-program-name">用户模板名称</label>
      <input
        id="height-terrain-program-name"
        v-model="state.terrainProgramDraftName"
        class="height-template-name-input"
        type="text"
        maxlength="60"
      />
      <p class="height-action-help">先在上方单步模板中设置参数，再逐步加入编排；最多 12 步。</p>
      <ol v-if="state.terrainProgramDraftSteps.length" class="height-template-step-list">
        <li v-for="(step, index) in state.terrainProgramDraftSteps" :key="`${index}-${step.operation}`">
          <span>{{ index + 1 }}. {{ terrainProgramStepLabel(step) }}</span>
          <UiButton class="ui-icon-action" :aria-label="`移除第 ${index + 1} 步`" @click="callbacks.onTerrainProgramStepRemove?.(index)">×</UiButton>
        </li>
      </ol>
      <p v-else class="height-action-help">尚未加入步骤。</p>
      <div class="height-transform-actions">
        <UiButton variant="secondary" :disabled="state.terrainProgramDraftSteps.length >= 12" @click="callbacks.onTerrainProgramStepAdd?.()">加入当前步骤</UiButton>
        <UiButton variant="secondary" :disabled="!state.terrainProgramDraftSteps.length" @click="callbacks.onTerrainProgramDraftClear?.()">清空步骤</UiButton>
        <UiButton variant="secondary" :disabled="!state.terrainProgramDraftSteps.length || !state.terrainProgramDraftName.trim()" @click="callbacks.onTerrainProgramSave?.(state.terrainProgramDraftName)">保存模板</UiButton>
      </div>
      <div class="height-template-library-actions">
        <UiButton variant="secondary" :disabled="!state.terrainProgramCanDelete" @click="callbacks.onTerrainProgramDelete?.()">删除所选用户模板</UiButton>
        <UiButton variant="secondary" :disabled="!state.terrainProgramCanRestore" @click="callbacks.onTerrainProgramRestore?.()">恢复上次删除</UiButton>
        <UiPanelIoActions
          label="用户地形模板导入导出"
          :export-actions="terrainProgramExportActions"
          :import-actions="terrainProgramImportActions"
          @export="handleTerrainProgramExport"
          @import="handleTerrainProgramImport"
        />
      </div>
      <p v-if="state.terrainProgramNotice" class="height-transform-preview" aria-live="polite">{{ state.terrainProgramNotice }}</p>
    </div>
  </section>

  <section class="height-transform-panel" aria-labelledby="height-transform-title">
    <div class="height-transform-heading">
      <strong id="height-transform-title">高度区间条件变换</strong>
      <span>先预检，再执行</span>
    </div>
    <p class="height-action-help">使用首层当前高度范围与锁定选区执行数学变换。</p>
    <UiSelectField
      label="条件运算"
      input-id="height-transform-operator"
      class-name="height-transform-select"
      :model-value="state.transformOperator"
      :options="transformOperatorOptions"
      @update:model-value="setTransformOperator"
    />
    <UiSliderField
      label="操作数"
      :model-value="state.transformOperand"
      :min="transformOperandConfig.min"
      :max="transformOperandConfig.max"
      :step="transformOperandConfig.step"
      @input="setTransformOperand"
    />
    <p v-if="state.transformPreview" class="height-transform-preview" :class="{valid: state.transformPreview.valid}" aria-live="polite">
      {{ state.transformPreview.notice }}
    </p>
    <div v-if="state.transformPreview?.valid" class="height-transform-legend" aria-label="条件变换地图预览图例">
      <span class="raised"><i></i>升高 {{ state.transformPreview.raisedCount }}</span>
      <span class="lowered"><i></i>降低 {{ state.transformPreview.loweredCount }}</span>
    </div>
    <p v-if="state.transformPreview?.rendererPreview" class="height-transform-gpu-stats">
      GPU 预览 {{ state.transformPreview.rendererPreview.cells }} cells / {{ state.transformPreview.rendererPreview.triangleCount }} triangles / {{ state.transformPreview.rendererPreview.buildMs }} ms
    </p>
    <p v-else class="height-action-help">预检只返回候选数、变化数和高度范围，不把完整 cell 列表送入 UI。</p>
    <div class="height-transform-actions">
      <UiButton variant="secondary" :disabled="!state.active" @click="callbacks.onConditionalTransformPreview?.()">预检条件</UiButton>
      <UiButton variant="secondary" :disabled="!state.active || !state.transformPreview?.valid" @click="callbacks.onConditionalTransformApply?.()">执行变换</UiButton>
    </div>
  </section>
    </div>
  </details>

  <div v-if="debugEnabled" class="height-history-actions">
    <UiButton v-if="debugEnabled" variant="secondary" @click="callbacks.onRegenerateRivers?.()">重算河流</UiButton>
    <UiButton variant="secondary" @click="callbacks.onRegenerateBase?.()">重建地貌与聚落</UiButton>
    <UiButton variant="secondary" @click="callbacks.onRegenerateDownstream?.()">重建世界内容</UiButton>
  </div>

  <section class="heightmap-import-launcher" aria-labelledby="heightmap-import-title">
    <div>
      <h2 id="heightmap-import-title">高度图导入</h2>
      <p>选择灰度图预览地形，确认后生成新地图。</p>
    </div>
    <UiButton class="heightmap-workbench-open" variant="secondary" @click="openImportWorkbench">导入工作台</UiButton>
    <p id="heightmap-import-status" class="file-operation-status" aria-live="polite"></p>
  </section>

  <Teleport to="body">
    <section
      v-if="workbenchOpen"
      ref="workbenchRef"
      class="heightmap-import-workbench"
      :data-window-collapsed="workbenchCollapsed"
      :style="workbenchStyle"
      tabindex="-1"
      role="dialog"
      aria-labelledby="heightmap-workbench-title"
      @pointerdown.stop
      @wheel.stop
    >
      <header class="heightmap-workbench-header" @pointerdown="startWorkbenchDrag">
        <strong id="heightmap-workbench-title">高度图导入工作台</strong>
        <div class="ui-window-actions">
          <UiWindowToggle v-model="workbenchCollapsed" controls="heightmap-workbench-content" />
          <ElButton class="ui-icon-action ui-close-button ui-window-close heightmap-workbench-close" aria-label="关闭高度图导入工作台" @pointerdown.stop @click="closeImportWorkbench" />
        </div>
      </header>

      <div id="heightmap-workbench-content" v-show="!workbenchCollapsed" class="heightmap-workbench-body">
        <div class="heightmap-preview-card">
          <canvas ref="previewCanvas" class="heightmap-preview-canvas" :class="{empty: !previewStats}"></canvas>
          <div v-if="!previewStats" class="heightmap-preview-placeholder">选择本地图片后预览</div>
        </div>

        <UiMetricGrid :metrics="previewMetrics" class-name="heightmap-preview-metrics" />

        <section v-if="profileMatchStats" class="heightmap-profile-section" aria-label="导入配置匹配">
          <header>
            <strong>导入配置匹配</strong>
            <span>{{ profileMatchSummary }}</span>
          </header>
          <UiMetricGrid :metrics="profileMatchMetrics" class-name="heightmap-profile-metrics" />
          <div v-if="profileMismatchVisible" class="heightmap-profile-mismatch">
            <div v-if="profileMissingPreview.length" class="heightmap-profile-mismatch-group">
              <span>未匹配配置色</span>
              <div>
                <span v-for="entry in profileMissingPreview" :key="`missing-${entry.key}`" class="heightmap-profile-chip">
                  <i :style="{backgroundColor: entry.color}"></i>
                  {{ entry.color }}
                </span>
              </div>
            </div>
            <div v-if="profileCurrentOnlyPreview.length" class="heightmap-profile-mismatch-group">
              <span>当前额外色</span>
              <div>
                <span
                  v-for="entry in profileCurrentOnlyPreview"
                  :key="`extra-${entry.key}`"
                  class="heightmap-profile-extra-entry"
                >
                  <button
                    type="button"
                    class="heightmap-profile-chip heightmap-profile-chip-button"
                    @click="selectPaletteEntry(entry.key)"
                  >
                    <i :style="{backgroundColor: entry.hex}"></i>
                    {{ entry.hex }}
                  </button>
                  <UiButton variant="secondary" @click="addCurrentOnlyProfileEntry(entry)">加入</UiButton>
                </span>
              </div>
            </div>
          </div>
          <p v-if="profileExportSummary" class="heightmap-profile-export-summary">{{ profileExportSummary }}</p>
        </section>

        <section v-if="previewHistogram.length" class="heightmap-histogram-section" aria-label="亮度直方图">
          <header>
            <strong>亮度直方图</strong>
            <span>{{ histogramSummary }}</span>
          </header>
          <div class="heightmap-histogram-bars">
            <i
              v-for="bin in histogramBars"
              :key="bin.index"
              :style="{height: `${bin.height}%`}"
              :title="bin.title"
            ></i>
          </div>
          <div class="heightmap-histogram-axis">
            <span>暗</span>
            <span>亮</span>
          </div>
        </section>

        <section v-show="previewStats" class="heightmap-band-section" aria-label="采样格高度色带预览">
          <header>
            <strong>高度色带预览</strong>
            <span>{{ heightBandSummary }}</span>
          </header>
          <canvas ref="heightBandCanvas" class="heightmap-band-canvas"></canvas>
        </section>

        <section v-if="comparisonMetrics.length" class="heightmap-comparison-section" aria-label="应用前后对比">
          <header>
            <strong>应用前后对比</strong>
            <span>{{ comparisonSummary }}</span>
          </header>
          <UiMetricGrid :metrics="comparisonMetrics" class-name="heightmap-comparison-metrics" />
        </section>

        <section v-show="previewStats" class="heightmap-difference-section" aria-label="高度差值热力图">
          <header>
            <strong>差值热力图</strong>
            <span>{{ heightDifferenceSummary }}</span>
          </header>
          <canvas ref="heightDifferenceCanvas" class="heightmap-difference-canvas"></canvas>
        </section>

        <div class="heightmap-import-fields">
          <UiSliderField
            label="最低高度"
            input-id="heightmap-import-min"
            output-id="heightmap-import-min-value"
            field-class="heightmap-import-field"
            value-tag="output"
            :model-value="heightmapImportMin"
            :min="0"
            :max="99"
            :step="1"
            @input="setHeightmapImportMin"
          />
          <UiSliderField
            label="最高高度"
            input-id="heightmap-import-max"
            output-id="heightmap-import-max-value"
            field-class="heightmap-import-field"
            value-tag="output"
            :model-value="heightmapImportMax"
            :min="1"
            :max="100"
            :step="1"
            @input="setHeightmapImportMax"
          />
          <UiSwitchField
            label="反转黑白"
            input-id="heightmap-import-invert"
            field-class="heightmap-import-check"
            :checked="heightmapImportInvert"
            @change="heightmapImportInvert = $event"
          />
          <UiSelectField
            label="适应方式"
            input-id="heightmap-import-fit"
            class-name="heightmap-import-select"
            :model-value="heightmapImportFit"
            :options="heightmapFitOptions"
            @update:model-value="heightmapImportFit = $event"
          />
          <UiSelectField
            label="色板上限"
            input-id="heightmap-color-limit"
            class-name="heightmap-import-select"
            :model-value="heightmapColorLimit"
            :options="heightmapColorLimitOptions"
            @update:model-value="setHeightmapColorLimit"
          />
          <UiSelectField
            label="映射模式"
            input-id="heightmap-mapping-mode"
            class-name="heightmap-import-select"
            :model-value="heightmapMappingMode"
            :options="heightmapMappingModeOptions"
            @update:model-value="setHeightmapMappingMode"
          />
          <UiSliderField
            label="未分配高度"
            input-id="heightmap-unassigned-height"
            field-class="heightmap-import-field"
            :model-value="heightmapUnassignedHeight"
            :min="0"
            :max="100"
            :step="1"
            @input="setHeightmapUnassignedHeight"
          />
          <UiSelectField
            label="未分配颜色"
            input-id="heightmap-unassigned-strategy"
            class-name="heightmap-import-select"
            :model-value="heightmapUnassignedStrategy"
            :options="heightmapUnassignedStrategyOptions"
            @update:model-value="setHeightmapUnassignedStrategy"
          />
        </div>

        <section class="heightmap-palette-section" aria-label="量化色板">
          <header class="heightmap-palette-header">
            <strong>量化色板</strong>
            <span>{{ paletteSummary }}</span>
          </header>
          <div v-if="previewPalette.length" class="heightmap-palette-toolbar">
            <span>{{ batchPaletteSummary }}</span>
            <UiButton variant="secondary" @click="selectAllBatchPalette">全选</UiButton>
            <UiButton variant="secondary" :disabled="!batchPaletteKeys.length" @click="clearBatchPaletteSelection">清空</UiButton>
          </div>
          <div v-if="previewPalette.length" class="heightmap-palette-grid">
            <div
              v-for="entry in previewPalette"
              :key="entry.key"
              class="heightmap-palette-item"
              :class="{selected: isBatchPaletteSelected(entry.key)}"
            >
              <label class="heightmap-palette-checkbox">
                <input
                  type="checkbox"
                  :aria-label="`批量选择 ${entry.hex}`"
                  :checked="isBatchPaletteSelected(entry.key)"
                  @change="toggleBatchPaletteEntry(entry.key, $event.target.checked)"
                />
              </label>
              <button
                type="button"
                class="heightmap-palette-swatch"
                :class="{active: selectedPaletteKey === entry.key}"
                :title="`${entry.hex} / ${entry.pixels} px / 高度 ${entry.height}${entry.manual ? ' / 手动' : ''}`"
                @click="selectPaletteEntry(entry.key)"
              >
                <i :style="{backgroundColor: entry.hex}"></i>
                <span>{{ entry.hex }}</span>
                <small>{{ entry.percent }} / h {{ entry.height }}{{ entry.manual ? " 手动" : "" }}</small>
              </button>
            </div>
          </div>
          <p v-else class="heightmap-palette-empty">选择图片后生成采样色板。</p>
        </section>

        <section v-if="batchSelectedEntries.length" class="heightmap-assignment-panel" aria-label="批量色块高度赋值">
          <header>
            <strong>批量赋高</strong>
            <span>{{ batchSelectedEntries.length }} 色</span>
          </header>
          <UiSliderField
            label="批量高度"
            field-class="heightmap-assignment-slider"
            :model-value="batchAssignmentHeight"
            :min="0"
            :max="100"
            :step="1"
            @input="setBatchPaletteHeight"
          />
          <div class="heightmap-assignment-presets">
            <UiButton
              v-for="preset in heightAssignmentPresets"
              :key="preset.value"
              variant="secondary"
              @click="assignBatchPaletteHeight(preset.value)"
            >
              {{ preset.label }}
            </UiButton>
            <UiButton variant="secondary" @click="clearBatchPaletteHeight">恢复自动</UiButton>
          </div>
        </section>

        <section v-if="selectedPaletteEntry" class="heightmap-assignment-panel" aria-label="色块高度赋值">
          <header>
            <span class="heightmap-assignment-color" :style="{backgroundColor: selectedPaletteEntry.hex}"></span>
            <strong>{{ selectedPaletteEntry.hex }}</strong>
            <span>{{ selectedPaletteEntry.manual ? "手动高度" : `自动高度 ${selectedPaletteEntry.autoHeight}` }}</span>
          </header>
          <UiSliderField
            label="色块高度"
            field-class="heightmap-assignment-slider"
            :model-value="selectedPaletteEntry.height"
            :min="0"
            :max="100"
            :step="1"
            @input="setSelectedPaletteHeight"
          />
          <div class="heightmap-assignment-presets">
            <UiButton
              v-for="preset in heightAssignmentPresets"
              :key="preset.value"
              variant="secondary"
              @click="assignSelectedPaletteHeight(preset.value)"
            >
              {{ preset.label }}
            </UiButton>
            <UiButton variant="secondary" @click="clearSelectedPaletteHeight">恢复自动</UiButton>
          </div>
          <div v-if="selectedPaletteInProfile" class="heightmap-profile-selected-actions">
            <UiButton variant="secondary" @click="removeSelectedProfileEntry">从配置移除</UiButton>
          </div>
        </section>

        <section v-if="pendingUnassignedBlocked && pendingPalette.length" class="heightmap-pending-section" aria-label="待处理颜色">
          <header class="heightmap-pending-header">
            <div>
              <strong>待处理颜色</strong>
              <span>{{ pendingPaletteSummary }}</span>
            </div>
            <div class="heightmap-pending-actions">
              <UiButton variant="secondary" :disabled="!canPagePendingPaletteBack" @click="changePendingPalettePage(-1)">上一页</UiButton>
              <UiButton variant="secondary" :disabled="!canPagePendingPaletteForward" @click="changePendingPalettePage(1)">下一页</UiButton>
              <UiButton variant="secondary" @click="promoteVisiblePendingPaletteEntries">加入显示色</UiButton>
              <UiButton v-if="canExpandColorLimit" variant="secondary" @click="expandHeightmapColorLimit">扩大色板</UiButton>
            </div>
          </header>
          <div class="heightmap-pending-grid">
            <div v-for="entry in pendingPalette" :key="entry.key" class="heightmap-pending-item">
              <i :style="{backgroundColor: entry.hex}"></i>
              <span>{{ entry.hex }}</span>
              <small>{{ entry.percent }} / {{ formatNumber(entry.pixels, unitPreferences) }} px</small>
              <UiButton variant="secondary" @click="promotePendingPaletteEntry(entry)">加入</UiButton>
            </div>
          </div>
        </section>

        <div class="heightmap-workbench-actions">
          <UiPanelIoActions
            class-name="heightmap-workbench-io-actions"
            label="高度图导入导出"
            :export-actions="heightmapWorkbenchExportActions"
            :import-actions="heightmapWorkbenchImportActions"
            @export="handleHeightmapWorkbenchExport"
            @import="handleHeightmapWorkbenchImport"
          />
          <UiButton class="heightmap-apply-action" variant="primary" :disabled="!canApplyHeightmap" @click="applyHeightmapImport">应用到地图</UiButton>
          <UiButton variant="secondary" @click="closeImportWorkbench">取消</UiButton>
        </div>

        <p class="height-action-help">应用会替换当前地图并清空撤销历史。请先保存当前地图。</p>
        <p v-if="pendingUnassignedWarning" class="heightmap-pending-warning">{{ pendingUnassignedWarning }}</p>
        <p class="heightmap-preview-status" aria-live="polite">{{ previewStatus }}</p>
      </div>
    </section>
  </Teleport>
</template>

<script setup>
import {computed, nextTick, onBeforeUnmount, ref, watch} from "vue";
import {Bottom, Brush, Delete, MagicStick, Minus, Select, Top, View} from "@element-plus/icons-vue";
import UiButton from "./base/UiButton.vue";
import UiMetricGrid from "./base/UiMetricGrid.vue";
import UiPanelIoActions from "./base/UiPanelIoActions.vue";
import UiSelectField from "./base/UiSelectField.vue";
import UiSliderField from "./base/UiSliderField.vue";
import UiSwitchField from "./base/UiSwitchField.vue";
import UiStateBanner from "./base/UiStateBanner.vue";
import {formatHeight, formatNumber} from "../../display-units.js";
import {useDebugMode} from "../composables/use-debug-mode.js";
import {useUnitPreferences} from "../composables/use-unit-preferences.js";
import {useManagedOverlay} from "../composables/use-managed-overlay.js";
import UiWindowToggle from "./base/UiWindowToggle.vue";
import {BRUSH_RADIUS_ID, HEIGHT_BRUSH_STRENGTH, normalizeBrushRadius, normalizeBrushStrength, readBrushRadiusContract} from "../../../runtime/brush-radius-contract.js";
import {beginDirectManipulationSession} from "../../../runtime/direct-manipulation-session.js";

const heightRadius = readBrushRadiusContract(BRUSH_RADIUS_ID.HEIGHT);
const heightSelectionRadius = readBrushRadiusContract(BRUSH_RADIUS_ID.HEIGHT_SELECTION);

defineOptions({
  name: "HeightPanel"
});

const props = defineProps({
  state: {
    type: Object,
    required: true
  },
  callbacks: {
    type: Object,
    default: () => ({})
  }
});

const actions = Object.freeze([
  {value: "raise", label: "抬升"},
  {value: "lower", label: "降低"},
  {value: "smooth", label: "平滑"},
  {value: "flatten", label: "整平"},
  {value: "disrupt", label: "扰动"},
  {value: "fill", label: "填充"},
  {value: "line", label: "线段"}
]);
const playerActions = Object.freeze([
  {value: "raise", label: "抬升地形", icon: Top},
  {value: "lower", label: "降低地形", icon: Bottom},
  {value: "level", label: "等高地形", icon: Minus}
]);
const scopes = Object.freeze([
  {value: "all", label: "全部"},
  {value: "land", label: "仅陆地"},
  {value: "water", label: "仅水域"}
]);
const transformOperatorOptions = Object.freeze([
  {value: "add", label: "加高（+）"},
  {value: "subtract", label: "降低（−）"},
  {value: "multiply", label: "乘算（×）"},
  {value: "divide", label: "除算（÷）"},
  {value: "exponent", label: "指数（^）"}
]);
const terrainSelectionSourceOptions = Object.freeze([
  {value: "height-band", label: "当前高度区间"},
  {value: "cursor-circle", label: "光标圆形"},
  {value: "rectangle", label: "矩形框选"},
  {value: "connected-height", label: "连通等高区"},
  {value: "paint", label: "画笔拖选"}
]);
const terrainTemplateOptions = Object.freeze([
  {value: "plateau", label: "高原塑形"},
  {value: "basin", label: "盆地塑形"},
  {value: "terraces", label: "阶地量化"},
  {value: "rugged", label: "破碎地形"}
]);
const terrainProgramExportActions = Object.freeze([{key: "templates", label: "导出用户模板"}]);
const terrainProgramImportActions = Object.freeze([{key: "templates", label: "导入用户模板", accept: ".json,application/json"}]);
const transformOperandDefaults = Object.freeze({add: 5, subtract: 5, multiply: 0.9, divide: 1.1, exponent: 0.9});
const heightmapFitOptions = Object.freeze([
  {value: "stretch", label: "拉伸铺满"},
  {value: "crop", label: "保持比例裁剪"}
]);
const heightmapColorLimitOptions = Object.freeze([
  {value: 16, label: "16 色"},
  {value: 32, label: "32 色"},
  {value: 64, label: "64 色"},
  {value: 128, label: "128 色"}
]);
const heightmapMappingModeOptions = Object.freeze([
  {value: "grayscale", label: "灰度"},
  {value: "luminance", label: "亮度"},
  {value: "hue", label: "色相"},
  {value: "fmg-scheme", label: "FMG 色带"},
  {value: "manual", label: "手动"}
]);
const heightmapUnassignedStrategyOptions = Object.freeze([
  {value: "fixed-height", label: "固定高度"},
  {value: "nearest-palette", label: "合并最近色"},
  {value: "mark-pending", label: "标记待处理"}
]);
const heightAssignmentPresets = Object.freeze([
  {value: 8, label: "水域"},
  {value: 28, label: "低地"},
  {value: 45, label: "丘陵"},
  {value: 68, label: "山地"},
  {value: 92, label: "峰值"}
]);
const derivedSystemLabels = Object.freeze({
  climate: "气候",
  rivers: "河流",
  routes: "路线",
  biomes: "生物群系",
  cities: "聚落",
  states: "国家",
  provinces: "省份",
  cultures: "文化",
  religions: "宗教",
  markers: "标记",
  zones: "地区",
  military: "军事",
  economy: "经济",
  diplomacy: "外交"
});
const heightmapProfileDocumentType = "webgl-generator-heightmap-import-profile";
const heightmapProfileDocumentVersion = 1;
const pendingPalettePageSize = 12;
const fmgHeightColorStops = Object.freeze([
  {height: 8, color: [38, 92, 145]},
  {height: 18, color: [63, 126, 174]},
  {height: 24, color: [88, 142, 76]},
  {height: 42, color: [135, 157, 82]},
  {height: 58, color: [158, 127, 72]},
  {height: 76, color: [128, 118, 106]},
  {height: 92, color: [232, 228, 212]}
]);
const heightPreviewStops = Object.freeze([
  {height: 0, color: [28, 65, 111]},
  {height: 18, color: [58, 117, 169]},
  {height: 22, color: [91, 139, 73]},
  {height: 45, color: [145, 158, 83]},
  {height: 65, color: [158, 127, 72]},
  {height: 82, color: [128, 118, 106]},
  {height: 100, color: [236, 232, 218]}
]);
const unitPreferences = useUnitPreferences();
const debugEnabled = useDebugMode();
if (debugEnabled.value) props.state.preserveSurface = false;
else normalizePlayerHeightState();
const visibleActions = computed(() => debugEnabled.value ? actions : playerActions);
const isPlayerSmoothingSelection = computed(() => !debugEnabled.value && Boolean(props.state.terrainSelectionPaintState));
const isPlayerLevelAction = computed(() => props.state.action === "level");
const brushValueLabel = computed(() => isPlayerLevelAction.value ? "扰动" : "强度");
const brushValue = computed(() => isPlayerLevelAction.value ? props.state.levelPerturbation : props.state.strength);
const brushValueRange = computed(() => isPlayerLevelAction.value ? HEIGHT_BRUSH_STRENGTH.levelPerturbation : HEIGHT_BRUSH_STRENGTH.strength);
const currentPlayerToolLabel = computed(() => {
  if (props.state.terrainSelectionPaintState === "painting") return "正在涂选平滑范围";
  if (props.state.terrainSelectionPaintState === "pending") return "平滑范围：等待落笔";
  const target = props.state.affectSeafloor ? "地形与海底" : "陆地";
  if (props.state.action === "level") return `当前：等高${target}`;
  return props.state.action === "lower" ? `当前：降低${target}` : `当前：抬升${target}`;
});
const playerSmoothingSelectionLabel = computed(() => {
  if (props.state.terrainSelectionPaintState === "painting") return "正在地图上涂选";
  if (props.state.terrainSelectionPaintState === "pending") return "等待在地图落笔";
  return props.state.terrainSelection?.valid ? `已选 ${props.state.terrainSelection.count} 处陆地` : "尚未选择范围";
});
const visibleLastNotice = computed(() => {
  const notice = String(props.state.lastNotice || "");
  if (debugEnabled.value) return notice;
  return notice
    .replace(/grid cells?/gi, "处地图区域")
    .replace(/pack cells?/gi, "处地图区域")
    .replace(/cells?/gi, "处地图区域")
    .replace(/stamps?/gi, "次落笔");
});
const heightmapImportMin = ref(0);
const heightmapImportMax = ref(100);
const heightmapImportInvert = ref(false);
const heightmapImportFit = ref("stretch");
const heightmapColorLimit = ref(32);
const heightmapMappingMode = ref("grayscale");
const heightmapUnassignedHeight = ref(0);
const heightmapUnassignedStrategy = ref("fixed-height");
const workbenchOpen = ref(false);
const workbenchRef = ref(null);
const workbenchCollapsed = ref(false);
const previewCanvas = ref(null);
const heightBandCanvas = ref(null);
const heightDifferenceCanvas = ref(null);
const previewImage = ref(null);
const selectedFile = ref(null);
const previewStats = ref(null);
const previewHistogram = ref([]);
const heightBandStats = ref(null);
const heightDifferenceStats = ref(null);
const previewPalette = ref([]);
const pendingPalette = ref([]);
const pendingPalettePage = ref(0);
const pendingPalettePageCount = ref(0);
const selectedPaletteKey = ref(null);
const batchPaletteKeys = ref([]);
const batchAssignmentHeight = ref(45);
const manualAssignments = ref({});
const importedProfileKeys = ref([]);
const importedProfileAssignments = ref([]);
const importedProfileName = ref("");
const profileMatchStats = ref(null);
const previewStatus = ref("尚未选择图片");
const workbenchPosition = ref({left: 760, top: 110});
let dragState = null;
let workbenchDragSession = null;
let latestHeightBandSamples = null;

useManagedOverlay(workbenchRef, workbenchOpen, {
  id: "heightmap-import-workbench",
  collapsed: workbenchCollapsed,
  onClose: () => closeImportWorkbench()
});
watch(workbenchOpen, open => { if (!open) workbenchCollapsed.value = false; });

const activePreviewState = computed(() => {
  const candidates = [
    [props.state.transformPreview, "条件变换预览中"],
    [props.state.terrainProgramPreview, "多步骤地形程序预览中"],
    [props.state.terrainTemplatePreview, "地形模板预览中"],
    [props.state.globalToolPreview, "全局高度工具预览中"],
    [props.state.seafloorResetPreview, "海底重设预览中"]
  ];
  const current = candidates.find(([preview]) => Boolean(preview));
  if (!current) return null;
  return {
    title: current[1],
    message: current[0]?.notice || "紫色区域为预览范围。"
  };
});

const summaryMetrics = computed(() => {
  const current = props.state.currentHeightStats;
  return [
    {label: "状态", value: props.state.active ? "编辑中" : "未启用"},
    {label: "影响", value: formatNumber(props.state.lastAffected, unitPreferences.value)},
    {label: "高度", value: formatHeightRange(props.state.lastHeight)},
    {label: "均变", value: formatSignedHeightDelta(props.state.lastDelta)},
    {label: "待派生", value: formatDerivedStaleSystems(props.state.derivedStaleSystems)},
    {label: "历史", value: props.state.history ? `undo ${props.state.history.undo} / redo ${props.state.history.redo}` : "none"},
    {label: "当前均高", value: current ? formatHeight(current.average, unitPreferences.value) : "-"},
    {label: "陆地", value: current ? formatPercent(current.land / current.total) : "-"},
    {label: "低地", value: current ? formatPercent(current.lowland / current.total) : "-"},
    {label: "山地", value: current ? formatPercent(current.mountain / current.total) : "-"},
    {label: "海平面带", value: current ? formatPercent(current.seaLevelBand / current.total) : "-"}
  ];
});
const visibleSummaryMetrics = computed(() => {
  if (debugEnabled.value) return summaryMetrics.value;
  const current = props.state.currentHeightStats;
  return [
    ...(props.state.lastAffected ? [{label: "最近影响", value: formatNumber(props.state.lastAffected, unitPreferences.value)}] : []),
    {label: "当前均高", value: current ? formatHeight(current.average, unitPreferences.value) : "-"},
  ];
});
const transformOperandConfig = computed(() => {
  if (props.state.transformOperator === "add" || props.state.transformOperator === "subtract") return {min: 1, max: 30, step: 1};
  if (props.state.transformOperator === "exponent") return {min: 0.5, max: 1.5, step: 0.05};
  if (props.state.transformOperator === "multiply") return {min: 0, max: 3, step: 0.1};
  return {min: 0.1, max: 3, step: 0.1};
});

const targetSizeLabel = computed(() => `${Number(props.state.graphWidth) || 1440} x ${Number(props.state.graphHeight) || 960}`);
const workbenchStyle = computed(() => ({
  left: `${workbenchPosition.value.left}px`,
  top: `${workbenchPosition.value.top}px`
}));
const previewMetrics = computed(() => [
  {label: "图片", value: previewStats.value?.filename || "未选择"},
  {label: "图片尺寸", value: previewStats.value ? `${previewStats.value.imageWidth} x ${previewStats.value.imageHeight}` : "-"},
  {label: "目标图幅", value: targetSizeLabel.value},
  {label: "亮度范围", value: previewStats.value ? `${previewStats.value.brightnessMin} - ${previewStats.value.brightnessMax}` : "-"},
  {label: "色板", value: previewStats.value ? `${previewStats.value.paletteColors} / ${previewStats.value.paletteBuckets}` : "-"},
  {label: "映射模式", value: mappingModeLabel(heightmapMappingMode.value)},
  {label: "高度映射", value: `${heightmapImportMin.value} - ${heightmapImportMax.value}`},
  {label: "未分配高度", value: heightmapUnassignedHeight.value},
  {label: "未分配颜色", value: unassignedStrategyLabel(heightmapUnassignedStrategy.value)},
  {label: "配置匹配", value: profileMatchStats.value ? `${profileMatchStats.value.matched}/${profileMatchStats.value.profileTotal}` : "-"},
  {label: "适应方式", value: heightmapImportFit.value === "crop" ? "保持比例裁剪" : "拉伸铺满"}
]);
const paletteSummary = computed(() => {
  if (!previewPalette.value.length) return "未生成";
  const selected = previewPalette.value.find(entry => entry.key === selectedPaletteKey.value);
  if (selected) return `${previewPalette.value.length} 色，已高亮 ${selected.hex}`;
  return `${previewPalette.value.length} 色，点击色块高亮区域`;
});
const selectedPaletteEntry = computed(() => previewPalette.value.find(entry => entry.key === selectedPaletteKey.value) || null);
const selectedPaletteInProfile = computed(() => (
  selectedPaletteKey.value !== null && importedProfileKeys.value.includes(String(selectedPaletteKey.value))
));
const usesPaletteImport = computed(() => heightmapMappingMode.value !== "grayscale" || previewPalette.value.some(entry => entry.manual));
const heightmapWorkbenchExportActions = computed(() => [
  {key: "profile", label: "导出配置", disabled: !previewPalette.value.length}
]);
const heightmapWorkbenchImportActions = Object.freeze([
  {key: "image", label: "选择图片", accept: "image/*"},
  {key: "profile", label: "导入配置", accept: ".heightmap-import-profile.json,.json,application/json"}
]);
const pendingUnassignedBlocked = computed(() => (
  usesPaletteImport.value &&
  heightmapUnassignedStrategy.value === "mark-pending" &&
  Number(previewStats.value?.unassignedPixels || 0) > 0
));
const canApplyHeightmap = computed(() => Boolean(selectedFile.value) && !pendingUnassignedBlocked.value);
const canExpandColorLimit = computed(() => nextColorLimit(heightmapColorLimit.value) > heightmapColorLimit.value);
const canPagePendingPaletteBack = computed(() => pendingPalettePage.value > 0);
const canPagePendingPaletteForward = computed(() => pendingPalettePage.value + 1 < pendingPalettePageCount.value);
const pendingUnassignedWarning = computed(() => {
  if (!pendingUnassignedBlocked.value) return "";
  const pixels = formatNumber(previewStats.value.unassignedPixels, unitPreferences.value);
  const buckets = formatNumber(previewStats.value.unassignedBuckets, unitPreferences.value);
  return `仍有 ${pixels} 个像素、${buckets} 个颜色桶待处理；请扩大色板上限、改为合并最近色，或切回固定高度后再应用。`;
});
const pendingPaletteSummary = computed(() => {
  const stats = previewStats.value;
  if (!stats) return "未生成";
  const shown = pendingPalette.value.length;
  if (pendingPalettePageCount.value > 1) {
    return `第 ${pendingPalettePage.value + 1}/${pendingPalettePageCount.value} 页，显示 ${shown} 色 / 共 ${formatNumber(stats.unassignedBuckets, unitPreferences.value)} 桶`;
  }
  return `显示 ${shown} 色 / 共 ${formatNumber(stats.unassignedBuckets, unitPreferences.value)} 桶`;
});
const batchSelectedEntries = computed(() => previewPalette.value.filter(entry => batchPaletteKeys.value.includes(entry.key)));
const batchPaletteSummary = computed(() => {
  if (!batchPaletteKeys.value.length) return "未选";
  return `已选 ${batchPaletteKeys.value.length} 色`;
});
const histogramBars = computed(() => {
  const counts = previewHistogram.value;
  const max = Math.max(...counts, 1);
  return counts.map((count, index) => ({
    index,
    height: Math.max(4, Math.round((count / max) * 100)),
    title: `${histogramBinLabel(index, counts.length)}：${formatPercent(count / histogramTotal(counts))}`
  }));
});
const histogramSummary = computed(() => {
  const counts = previewHistogram.value;
  if (!counts.length) return "未生成";
  const total = histogramTotal(counts);
  const third = Math.max(1, Math.floor(counts.length / 3));
  const low = sumHistogramRange(counts, 0, third);
  const middle = sumHistogramRange(counts, third, third * 2);
  const high = Math.max(0, total - low - middle);
  return `暗 ${formatPercent(low / total)} / 中 ${formatPercent(middle / total)} / 亮 ${formatPercent(high / total)}`;
});
const heightBandSummary = computed(() => {
  const stats = heightBandStats.value;
  if (!stats) return "未生成";
  return `高度 ${stats.min}-${stats.max} / 水域 ${formatPercent(stats.water / stats.total)}`;
});
const comparisonMetrics = computed(() => {
  const current = props.state.currentHeightStats;
  const next = heightBandStats.value;
  if (!current || !next) return [];
  return [
    {label: "当前高度", value: `${current.min}-${current.max}`},
    {label: "导入高度", value: `${next.min}-${next.max}`},
    {label: "当前水域", value: formatPercent(current.water / current.total)},
    {label: "导入水域", value: formatPercent(next.water / next.total)},
    {label: "平均变化", value: formatSignedNumber(next.average - current.average)},
    {label: "水域变化", value: formatSignedPercent(next.water / next.total - current.water / current.total)}
  ];
});
const comparisonSummary = computed(() => {
  const current = props.state.currentHeightStats;
  const next = heightBandStats.value;
  if (!current || !next) return "未生成";
  return `平均 ${formatSignedNumber(next.average - current.average)} / 水域 ${formatSignedPercent(next.water / next.total - current.water / current.total)}`;
});
const profileMatchMetrics = computed(() => {
  const stats = profileMatchStats.value;
  if (!stats) return [];
  return [
    {label: "配置色块", value: stats.profileTotal},
    {label: "已匹配", value: stats.matched},
    {label: "未匹配", value: stats.missing},
    {label: "当前额外", value: stats.currentOnly}
  ];
});
const profileMatchSummary = computed(() => {
  const stats = profileMatchStats.value;
  if (!stats) return "未导入";
  const name = stats.filename ? `${stats.filename} / ` : "";
  return `${name}匹配 ${stats.matched}/${stats.profileTotal}`;
});
const profileMismatchVisible = computed(() => Boolean(profileMissingPreview.value.length || profileCurrentOnlyPreview.value.length));
const profileMissingPreview = computed(() => profileMatchStats.value?.missingEntries?.slice(0, 8) || []);
const profileCurrentOnlyPreview = computed(() => profileMatchStats.value?.currentOnlyEntries?.slice(0, 8) || []);
const profileExportSummary = computed(() => {
  const stats = profileMatchStats.value;
  if (!stats || !importedProfileKeys.value.length) return "";
  return `导出配置将包含 ${stats.profileTotal} 色，保留 ${stats.missing} 个未匹配配置色，排除 ${stats.currentOnly} 个当前额外色。`;
});
const heightDifferenceSummary = computed(() => {
  const stats = heightDifferenceStats.value;
  if (!stats) return "未生成";
  return `升高 ${formatPercent(stats.raised / stats.total)} / 降低 ${formatPercent(stats.lowered / stats.total)} / 最大 ${formatSignedNumber(stats.maxDelta)}`;
});

watch([heightmapImportMin, heightmapImportMax, heightmapImportInvert, heightmapImportFit, heightmapColorLimit, heightmapMappingMode, heightmapUnassignedStrategy], () => {
  drawPreview();
});

watch(() => props.state.currentHeightPreview, () => {
  drawHeightDifferencePreview(latestHeightBandSamples);
});

watch(debugEnabled, enabled => {
  if (enabled) {
    props.state.preserveSurface = false;
    return;
  }
  normalizePlayerHeightState();
});

onBeforeUnmount(() => {
  workbenchDragSession?.cancel("unmount");
});

function setActive(active) {
  if (!debugEnabled.value) normalizePlayerHeightState();
  props.state.active = active;
  props.callbacks.onActiveChange?.(active);
}

function selectHeightAction(action) {
  if (!debugEnabled.value) {
    props.callbacks.onTerrainSelectionCancel?.();
    syncPlayerTerrainScope();
    setAction(action === "lower" || action === "level" ? action : "raise");
    return;
  }
  props.state.preserveSurface = false;
  setAction(action);
}

function setAction(action) {
  props.state.action = action;
  props.callbacks.onActionChange?.(action);
}

function setScope(scope) {
  props.state.scope = scope;
  clearTransformPreview();
}

function setRadius(radius) {
  if (isPlayerSmoothingSelection.value) return setTerrainSelectionRadius(radius);
  props.state.radius = normalizeBrushRadius(BRUSH_RADIUS_ID.HEIGHT, radius);
  props.callbacks.onBrushRadiusChange?.(BRUSH_RADIUS_ID.HEIGHT, props.state.radius);
}

function setAffectSeafloor(affectSeafloor) {
  props.state.affectSeafloor = Boolean(affectSeafloor);
  syncPlayerTerrainScope();
}

function setTerrainSelectionSource(source) {
  props.state.terrainSelectionSource = source === "cursor-circle" || source === "rectangle" || source === "connected-height" || source === "paint" ? source : "height-band";
  props.callbacks.onTerrainSelectionCancel?.();
}

function setTerrainSelectionRadius(radius) {
  props.state.terrainSelectionRadius = normalizeBrushRadius(BRUSH_RADIUS_ID.HEIGHT_SELECTION, radius);
  props.callbacks.onBrushRadiusChange?.(BRUSH_RADIUS_ID.HEIGHT_SELECTION, props.state.terrainSelectionRadius);
}

function setTerrainSelectionTolerance(tolerance) {
  props.state.terrainSelectionTolerance = tolerance;
}

function setTerrainSelectionFeather(value) {
  const rings = Math.max(0, Math.min(8, Math.trunc(Number(value) || 0)));
  props.state.terrainSelectionFeather = rings;
  props.callbacks.onTerrainSelectionFeatherChange?.(rings);
}

function setTerrainTemplateId(value) {
  props.state.terrainTemplateId = terrainTemplateOptions.some(option => option.value === value) ? value : "plateau";
  if (props.state.terrainTemplateId === "basin" && props.state.terrainTemplateTargetHeight === 68) props.state.terrainTemplateTargetHeight = 28;
  if (props.state.terrainTemplateId === "plateau" && props.state.terrainTemplateTargetHeight === 28) props.state.terrainTemplateTargetHeight = 68;
  clearTerrainTemplatePreview();
}

function setTerrainTemplateIntensity(value) {
  props.state.terrainTemplateIntensity = Math.max(0.1, Math.min(1, Number(value) || 0.7));
  clearTerrainTemplatePreview();
}

function setTerrainTemplateTargetHeight(value) {
  props.state.terrainTemplateTargetHeight = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  clearTerrainTemplatePreview();
}

function setTerrainTemplateTerraceStep(value) {
  props.state.terrainTemplateTerraceStep = Math.max(2, Math.min(25, Math.round(Number(value) || 10)));
  clearTerrainTemplatePreview();
}

function setTerrainTemplateAmplitude(value) {
  props.state.terrainTemplateAmplitude = Math.max(1, Math.min(30, Math.round(Number(value) || 12)));
  clearTerrainTemplatePreview();
}

function setTerrainProgramId(value) {
  props.callbacks.onTerrainProgramChange?.(value);
}

function terrainProgramStepLabel(step) {
  const base = terrainTemplateOptions.find(option => option.value === step.operation)?.label || step.operation;
  if (step.operation === "plateau" || step.operation === "basin") return `${base} / 目标 ${step.targetHeight} / 强度 ${step.intensity}`;
  if (step.operation === "terraces") return `${base} / 间隔 ${step.terraceStep} / 强度 ${step.intensity}`;
  if (step.operation === "rugged") return `${base} / 幅度 ${step.amplitude} / 强度 ${step.intensity}`;
  return base;
}

function handleTerrainProgramExport(key) {
  if (key !== "templates") return;
  const result = props.callbacks.onTerrainProgramExport?.();
  if (result?.ok && result.text) downloadJsonText(result.filename || "height-terrain-templates.json", result.text);
}

async function handleTerrainProgramImport({key, file}) {
  if (key !== "templates" || !file) return;
  try {
    props.callbacks.onTerrainProgramImport?.(await file.text());
  } catch (error) {
    props.state.terrainProgramNotice = `读取用户模板失败：${error.message}`;
  }
}

function clearTerrainTemplatePreview() {
  const hadPreview = Boolean(props.state.terrainTemplatePreview);
  props.state.terrainTemplatePreview = null;
  if (hadPreview) props.callbacks.onTerrainTemplateChange?.();
}

function terrainSelectionRequest(operation) {
  return {
    operation,
    source: props.state.terrainSelectionSource,
    scope: props.state.scope,
    lower: props.state.transformLower,
    upper: props.state.transformUpper,
    radius: props.state.terrainSelectionRadius,
    tolerance: props.state.terrainSelectionTolerance
  };
}

function setHeightStrength(key, value) {
  props.state[key] = normalizeBrushStrength(key, value);
  props.callbacks.onBrushStrengthChange?.(key, props.state[key]);
}

function setBrushValue(value) {
  setHeightStrength(isPlayerLevelAction.value ? "levelPerturbation" : "strength", value);
}

function setSelectionSmoothness(value) {
  props.state.selectionSmoothness = Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 100) / 100;
}

function startPlayerSmoothingSelection() {
  normalizePlayerHeightState();
  props.state.terrainSelectionSource = "paint";
  props.callbacks.onTerrainSelectionLock?.({
    operation: "replace",
    source: "paint",
    scope: "land",
    lower: 20,
    upper: 100,
    radius: props.state.terrainSelectionRadius,
    tolerance: 0
  });
}

function togglePlayerSmoothingSelection() {
  if (isPlayerSmoothingSelection.value) {
    props.callbacks.onTerrainSelectionCancel?.();
    return;
  }
  startPlayerSmoothingSelection();
}

function normalizePlayerHeightState() {
  props.state.affectSeafloor = Boolean(props.state.affectSeafloor);
  props.state.levelPerturbation = normalizeBrushStrength("levelPerturbation", props.state.levelPerturbation);
  syncPlayerTerrainScope();
  props.state.radius = normalizeBrushRadius(BRUSH_RADIUS_ID.HEIGHT, props.state.radius);
  if (props.state.action !== "raise" && props.state.action !== "lower" && props.state.action !== "level") setAction("raise");
}

function syncPlayerTerrainScope() {
  props.state.scope = props.state.affectSeafloor ? "all" : "land";
  props.state.preserveSurface = !props.state.affectSeafloor;
}

function setFillTolerance(tolerance) {
  props.state.fillTolerance = tolerance;
}

function setLineWidth(width) {
  props.state.lineWidth = normalizeBrushRadius(BRUSH_RADIUS_ID.HEIGHT_LINE, width);
  props.callbacks.onBrushRadiusChange?.(BRUSH_RADIUS_ID.HEIGHT_LINE, props.state.lineWidth);
}

function setLinePower(power) {
  setHeightStrength("linePower", power);
}

function setFalloff(falloff) {
  props.state.falloff = Boolean(falloff);
}

function regenerateFromBanner() {
  if (debugEnabled.value) return props.callbacks.onRegenerateDownstream?.();
  if (props.state.active) setActive(false);
  return props.callbacks.onRegenerateAll?.();
}

function setTransformLower(value) {
  props.state.transformLower = value;
  clearTransformPreview();
}

function setTransformUpper(value) {
  props.state.transformUpper = value;
  clearTransformPreview();
}

function setTransformOperator(value) {
  props.state.transformOperator = value;
  props.state.transformOperand = transformOperandDefaults[value] ?? 1;
  clearTransformPreview();
}

function setTransformOperand(value) {
  props.state.transformOperand = value;
  clearTransformPreview();
}

function clearTransformPreview() {
  const hadPreview = Boolean(props.state.transformPreview || props.state.globalToolPreview || props.state.terrainTemplatePreview || props.state.seafloorResetPreview);
  props.state.transformPreview = null;
  props.state.globalToolPreview = null;
  props.state.terrainTemplatePreview = null;
  props.state.seafloorResetPreview = null;
  if (hadPreview) props.callbacks.onConditionalTransformChange?.();
}

function setHeightmapImportMin(value) {
  heightmapImportMin.value = Math.min(Number(value) || 0, heightmapImportMax.value - 1);
}

function setHeightmapImportMax(value) {
  heightmapImportMax.value = Math.max(Number(value) || 100, heightmapImportMin.value + 1);
}

function setHeightmapColorLimit(value) {
  const next = Number(value);
  heightmapColorLimit.value = [16, 32, 64, 128].includes(next) ? next : 32;
  pendingPalettePage.value = 0;
}

function setHeightmapMappingMode(value) {
  heightmapMappingMode.value = heightmapMappingModeOptions.some(option => option.value === value) ? value : "grayscale";
  pendingPalettePage.value = 0;
}

function setHeightmapUnassignedHeight(value) {
  heightmapUnassignedHeight.value = clamp(Math.round(Number(value) || 0), 0, 100);
}

function setHeightmapUnassignedStrategy(value) {
  heightmapUnassignedStrategy.value = heightmapUnassignedStrategyOptions.some(option => option.value === value) ? value : "fixed-height";
  pendingPalettePage.value = 0;
}

function expandHeightmapColorLimit() {
  setHeightmapColorLimit(nextColorLimit(heightmapColorLimit.value));
}

function changePendingPalettePage(offset) {
  const pageCount = Math.max(1, pendingPalettePageCount.value || 1);
  pendingPalettePage.value = clamp(pendingPalettePage.value + offset, 0, pageCount - 1);
  drawPreview();
}

function promotePendingPaletteEntry(entry) {
  manualAssignments.value = {
    ...manualAssignments.value,
    [String(entry.key)]: clamp(Math.round(Number(entry.autoHeight) || 0), 0, 100)
  };
  selectedPaletteKey.value = entry.key;
  drawPreview();
}

function promoteVisiblePendingPaletteEntries() {
  if (!pendingPalette.value.length) return;
  const entries = pendingPalette.value.slice();
  const next = {...manualAssignments.value};
  for (const entry of entries) {
    next[String(entry.key)] = clamp(Math.round(Number(entry.autoHeight) || 0), 0, 100);
  }
  manualAssignments.value = next;
  selectedPaletteKey.value = entries[0].key;
  drawPreview();
  previewStatus.value = `已加入显示的 ${entries.length} 个待处理色。`;
}

function openImportWorkbench() {
  workbenchOpen.value = true;
  nextTick(() => drawPreview());
}

function closeImportWorkbench() {
  workbenchDragSession?.cancel("panel-close");
  workbenchOpen.value = false;
}

function handleHeightmapWorkbenchExport(key) {
  if (key === "profile") exportHeightmapProfile();
}

async function handleHeightmapWorkbenchImport({key, file}) {
  if (key === "image") await onHeightmapFileChange(file);
  if (key === "profile") await onHeightmapProfileFileChange(file);
}

async function onHeightmapFileChange(file) {
  if (!file) return;
  try {
    previewStatus.value = "正在读取图片...";
    selectedFile.value = file;
    previewImage.value = await loadPreviewImage(file);
    selectedPaletteKey.value = null;
    batchPaletteKeys.value = [];
    pendingPalettePage.value = 0;
    if (!importedProfileKeys.value.length) manualAssignments.value = {};
    await nextTick();
    drawPreview();
    previewStatus.value = importedProfileKeys.value.length
      ? `预览已更新，已套用配置匹配 ${profileMatchStats.value?.matched || 0} 个色块。`
      : "预览已更新，点击应用后才会重建地图。";
  } catch (error) {
    selectedFile.value = null;
    previewImage.value = null;
    previewStats.value = null;
    previewHistogram.value = [];
    heightBandStats.value = null;
    previewPalette.value = [];
    pendingPalette.value = [];
    pendingPalettePage.value = 0;
    pendingPalettePageCount.value = 0;
    selectedPaletteKey.value = null;
    batchPaletteKeys.value = [];
    manualAssignments.value = {};
    importedProfileKeys.value = [];
    importedProfileAssignments.value = [];
    importedProfileName.value = "";
    profileMatchStats.value = null;
    clearPreviewCanvas();
    previewStatus.value = `图片预览失败：${error instanceof Error ? error.message : String(error)}`;
  }
}

function applyHeightmapImport() {
  if (!selectedFile.value) {
    previewStatus.value = "请先选择一张图片。";
    return;
  }
  if (pendingUnassignedBlocked.value) {
    previewStatus.value = pendingUnassignedWarning.value;
    return;
  }
  document.dispatchEvent(new CustomEvent("heightmap-import-apply", {
    detail: {
      file: selectedFile.value,
      settings: createHeightmapImportSettings()
    }
  }));
  previewStatus.value = "已提交导入任务。";
  closeImportWorkbench();
}

async function onHeightmapProfileFileChange(file) {
  if (!file) return;
  try {
    const profile = parseHeightmapProfile(await file.text());
    applyHeightmapProfile(profile, file.name);
    const stats = profileMatchStats.value;
    previewStatus.value = previewPalette.value.length
      ? `已导入配置：${file.name}，匹配 ${stats?.matched || 0}/${stats?.profileTotal || 0} 个色块。`
      : `已导入配置：${file.name}，选择图片后可预览。`;
  } catch (error) {
    previewStatus.value = `配置导入失败：${error instanceof Error ? error.message : String(error)}`;
  }
}

function exportHeightmapProfile() {
  if (!previewPalette.value.length) {
    previewStatus.value = "请先选择图片并生成色板。";
    return;
  }
  const profile = createHeightmapProfileDocument();
  const filename = `${safeFilePart(selectedFile.value?.name || "heightmap")}.heightmap-import-profile.json`;
  downloadJsonText(filename, JSON.stringify(profile, null, 2));
  previewStatus.value = `配置已导出：${filename}，${profile.assignments.length} 个色块。`;
}

function createHeightmapImportSettings() {
  const assignments = previewPalette.value.map(entry => ({
    key: entry.key,
    color: entry.hex,
    height: entry.height,
    autoHeight: entry.autoHeight,
    pixels: entry.pixels,
    manual: entry.manual
  }));
  return {
    kind: usesPaletteImport.value ? "image-palette" : "image-grayscale",
    minHeight: heightmapImportMin.value,
    maxHeight: heightmapImportMax.value,
    invert: heightmapImportInvert.value,
    fitMode: heightmapImportFit.value,
    colorLimit: heightmapColorLimit.value,
    mappingMode: heightmapMappingMode.value,
    unassignedHeight: heightmapUnassignedHeight.value,
    unassignedStrategy: heightmapUnassignedStrategy.value,
    assignments
  };
}

function createHeightmapProfileDocument() {
  return {
    type: heightmapProfileDocumentType,
    version: heightmapProfileDocumentVersion,
    exportedAt: new Date().toISOString(),
    app: "fmg-webgl-reimplementation",
    settings: {
      minHeight: heightmapImportMin.value,
      maxHeight: heightmapImportMax.value,
      invert: heightmapImportInvert.value,
      fitMode: heightmapImportFit.value,
      colorLimit: heightmapColorLimit.value,
      mappingMode: heightmapMappingMode.value,
      unassignedHeight: heightmapUnassignedHeight.value,
      unassignedStrategy: heightmapUnassignedStrategy.value
    },
    assignments: createHeightmapProfileAssignments()
  };
}

function createHeightmapProfileAssignments() {
  if (!importedProfileKeys.value.length) {
    return previewPalette.value.map(profileAssignmentFromPaletteEntry);
  }
  const currentByKey = new Map(previewPalette.value.map(entry => [String(entry.key), entry]));
  const storedByKey = new Map(importedProfileAssignments.value.map(entry => [String(entry.key), entry]));
  return importedProfileKeys.value
    .map(key => profileAssignmentForKey(String(key), currentByKey, storedByKey))
    .filter(Boolean);
}

function profileAssignmentFromPaletteEntry(entry) {
  return {
    key: entry.key,
    color: entry.hex,
    height: entry.height,
    autoHeight: entry.autoHeight,
    pixels: entry.pixels,
    manual: entry.manual
  };
}

function profileAssignmentForKey(key, currentByKey, storedByKey) {
  const current = currentByKey.get(key);
  if (current) return profileAssignmentFromPaletteEntry(current);
  const stored = storedByKey.get(key);
  if (!stored) return null;
  const height = clamp(Math.round(Number(stored.height) || 0), 0, 100);
  return {
    key,
    color: stored.color,
    height,
    autoHeight: Number.isFinite(Number(stored.autoHeight)) ? clamp(Math.round(Number(stored.autoHeight)), 0, 100) : height,
    pixels: Math.max(0, Math.round(Number(stored.pixels) || 0)),
    manual: stored.manual !== false
  };
}

function parseHeightmapProfile(text) {
  const profile = JSON.parse(text);
  if (profile?.type !== heightmapProfileDocumentType) throw new Error("文件不是高度图导入配置");
  if (profile.version !== heightmapProfileDocumentVersion) throw new Error(`暂不支持的配置版本：${profile.version}`);
  if (!profile.settings || typeof profile.settings !== "object") throw new Error("配置文件缺少 settings");
  if (!Array.isArray(profile.assignments)) throw new Error("配置文件缺少 assignments");
  return profile;
}

function applyHeightmapProfile(profile, filename = "") {
  const settings = profile.settings || {};
  const minHeight = clamp(Math.round(Number(settings.minHeight) || 0), 0, 99);
  const maxHeight = clamp(Math.round(Number(settings.maxHeight) || 100), minHeight + 1, 100);
  heightmapImportMin.value = minHeight;
  heightmapImportMax.value = maxHeight;
  heightmapImportInvert.value = Boolean(settings.invert);
  heightmapImportFit.value = settings.fitMode === "crop" ? "crop" : "stretch";
  setHeightmapColorLimit(settings.colorLimit);
  setHeightmapMappingMode(settings.mappingMode);
  setHeightmapUnassignedHeight(settings.unassignedHeight);
  setHeightmapUnassignedStrategy(settings.unassignedStrategy);
  const normalized = normalizeProfileAssignments(profile.assignments);
  manualAssignments.value = normalized;
  importedProfileKeys.value = Object.keys(normalized);
  importedProfileAssignments.value = normalizeProfileAssignmentList(profile.assignments);
  importedProfileName.value = filename;
  selectedPaletteKey.value = null;
  batchPaletteKeys.value = [];
  drawPreview();
  updateProfileMatchStats();
}

function addCurrentOnlyProfileEntry(entry) {
  const key = String(entry?.key ?? "");
  const color = normalizeHexColor(entry?.hex);
  const height = clamp(Math.round(Number(entry?.height ?? entry?.autoHeight) || 0), 0, 100);
  if (!key || !color) return;
  manualAssignments.value = {
    ...manualAssignments.value,
    [key]: height
  };
  if (!importedProfileKeys.value.includes(key)) importedProfileKeys.value = [...importedProfileKeys.value, key];
  importedProfileAssignments.value = upsertProfileAssignment(importedProfileAssignments.value, {key, color, height});
  selectedPaletteKey.value = entry.key;
  drawPreview();
  previewStatus.value = `已加入配置：${color}，高度 ${height}。`;
}

function removeSelectedProfileEntry() {
  if (selectedPaletteKey.value === null) return;
  const key = String(selectedPaletteKey.value);
  const entry = selectedPaletteEntry.value;
  const color = normalizeHexColor(entry?.hex) || normalizeHexColor(importedProfileAssignments.value.find(item => String(item.key) === key)?.color) || "该色块";
  importedProfileKeys.value = importedProfileKeys.value.filter(item => String(item) !== key);
  importedProfileAssignments.value = importedProfileAssignments.value.filter(item => String(item.key) !== key);
  const nextManualAssignments = {...manualAssignments.value};
  delete nextManualAssignments[key];
  manualAssignments.value = nextManualAssignments;
  selectedPaletteKey.value = entry?.key ?? null;
  drawPreview();
  previewStatus.value = `已从配置移除：${color}。`;
}

function normalizeProfileAssignments(assignments) {
  const normalized = {};
  for (const assignment of assignments || []) {
    const key = String(assignment?.key ?? "");
    const height = Number(assignment?.height);
    if (!key || !Number.isFinite(height)) continue;
    normalized[key] = clamp(Math.round(height), 0, 100);
  }
  return normalized;
}

function normalizeProfileAssignmentList(assignments) {
  return (assignments || [])
    .map(assignment => {
      const key = String(assignment?.key ?? "");
      const height = Number(assignment?.height);
      const color = normalizeHexColor(assignment?.color);
      if (!key || !Number.isFinite(height) || !color) return null;
      return {
        key,
        color,
        height: clamp(Math.round(height), 0, 100),
        autoHeight: Number.isFinite(Number(assignment?.autoHeight)) ? clamp(Math.round(Number(assignment.autoHeight)), 0, 100) : undefined,
        pixels: Math.max(0, Math.round(Number(assignment?.pixels) || 0)),
        manual: assignment?.manual !== false
      };
    })
    .filter(Boolean);
}

function upsertProfileAssignment(assignments, nextAssignment) {
  const next = [];
  let replaced = false;
  for (const assignment of assignments || []) {
    if (String(assignment.key) === String(nextAssignment.key)) {
      next.push(nextAssignment);
      replaced = true;
    } else {
      next.push(assignment);
    }
  }
  if (!replaced) next.push(nextAssignment);
  return next;
}

function drawPreview() {
  const image = previewImage.value;
  const canvas = previewCanvas.value;
  if (!image || !canvas) {
    clearPreviewCanvas();
    return;
  }
  const size = previewSize();
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d", {willReadFrequently: true});
  if (!context) return;
  context.clearRect(0, 0, size.width, size.height);
  drawImageToCanvas(context, image, size.width, size.height, heightmapImportFit.value);
  const imageData = context.getImageData(0, 0, size.width, size.height);
  const brightness = readBrightnessStats(imageData.data, heightmapImportInvert.value);
  previewHistogram.value = brightness.histogram;
  const palette = quantizePalette(imageData.data, heightmapColorLimit.value, brightness);
  previewPalette.value = palette.entries;
  pendingPalette.value = palette.pendingEntries;
  updateProfileMatchStats();
  drawHeightBandPreview(imageData, palette.entries, brightness);
  if (!previewPalette.value.some(entry => entry.key === selectedPaletteKey.value)) selectedPaletteKey.value = null;
  trimBatchPaletteSelection();
  if (selectedPaletteKey.value !== null) {
    applyPaletteHighlight(imageData.data, selectedPaletteKey.value);
    context.putImageData(imageData, 0, 0);
  }
  previewStats.value = {
    filename: selectedFile.value?.name || "本地图片",
    imageWidth: image.naturalWidth || image.width || 0,
    imageHeight: image.naturalHeight || image.height || 0,
    brightnessMin: Math.round(brightness.min),
    brightnessMax: Math.round(brightness.max),
    paletteColors: palette.entries.length,
    paletteBuckets: palette.bucketCount,
    unassignedBuckets: palette.unassignedBuckets,
    unassignedPixels: palette.unassignedPixels
  };
}

function clearPreviewCanvas() {
  const canvas = previewCanvas.value;
  if (!canvas) return;
  const context = canvas.getContext("2d", {willReadFrequently: true});
  context?.clearRect(0, 0, canvas.width, canvas.height);
  previewHistogram.value = [];
  pendingPalette.value = [];
  pendingPalettePage.value = 0;
  pendingPalettePageCount.value = 0;
  if (!previewImage.value) profileMatchStats.value = null;
  clearHeightBandCanvas();
}

function updateProfileMatchStats() {
  if (!importedProfileKeys.value.length) {
    profileMatchStats.value = null;
    return;
  }
  const currentKeys = new Set(previewPalette.value.map(entry => String(entry.key)));
  const profileKeys = new Set(importedProfileKeys.value);
  const matched = importedProfileKeys.value.filter(key => currentKeys.has(key)).length;
  const missingEntries = importedProfileAssignments.value.filter(entry => !currentKeys.has(String(entry.key)));
  const currentOnlyEntries = previewPalette.value.filter(entry => !profileKeys.has(String(entry.key)));
  profileMatchStats.value = {
    filename: importedProfileName.value,
    profileTotal: importedProfileKeys.value.length,
    matched,
    missing: Math.max(0, importedProfileKeys.value.length - matched),
    currentOnly: Math.max(0, previewPalette.value.length - matched),
    missingEntries,
    currentOnlyEntries
  };
}

function clearHeightBandCanvas() {
  const canvas = heightBandCanvas.value;
  if (canvas) {
    const context = canvas.getContext("2d", {willReadFrequently: true});
    context?.clearRect(0, 0, canvas.width, canvas.height);
  }
  heightBandStats.value = null;
  latestHeightBandSamples = null;
  clearHeightDifferenceCanvas();
}

function previewSize() {
  const ratio = Math.max(0.1, (Number(props.state.graphWidth) || 1440) / (Number(props.state.graphHeight) || 960));
  let width = 380;
  let height = Math.round(width / ratio);
  if (height > 230) {
    height = 230;
    width = Math.round(height * ratio);
  }
  return {width: Math.max(160, width), height: Math.max(120, height)};
}

function drawImageToCanvas(context, image, width, height, fitMode) {
  if (fitMode !== "crop") {
    context.drawImage(image, 0, 0, width, height);
    return;
  }
  const imageWidth = Math.max(1, image.naturalWidth || image.width || width);
  const imageHeight = Math.max(1, image.naturalHeight || image.height || height);
  const targetRatio = width / height;
  const imageRatio = imageWidth / imageHeight;
  let sourceX = 0;
  let sourceY = 0;
  let sourceWidth = imageWidth;
  let sourceHeight = imageHeight;
  if (imageRatio > targetRatio) {
    sourceWidth = imageHeight * targetRatio;
    sourceX = (imageWidth - sourceWidth) / 2;
  } else if (imageRatio < targetRatio) {
    sourceHeight = imageWidth / targetRatio;
    sourceY = (imageHeight - sourceHeight) / 2;
  }
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
}

function readBrightnessStats(data, invert) {
  let min = Infinity;
  let max = -Infinity;
  const histogram = Array.from({length: 24}, () => 0);
  for (let offset = 0; offset < data.length; offset += 4) {
    const alpha = data[offset + 3] / 255;
    const red = data[offset] * alpha + 255 * (1 - alpha);
    const green = data[offset + 1] * alpha + 255 * (1 - alpha);
    const blue = data[offset + 2] * alpha + 255 * (1 - alpha);
    const raw = red * 0.2126 + green * 0.7152 + blue * 0.0722;
    const value = invert ? 255 - raw : raw;
    min = Math.min(min, value);
    max = Math.max(max, value);
    histogram[clamp(Math.floor((value / 256) * histogram.length), 0, histogram.length - 1)] += 1;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return {min: 0, max: 255, histogram};
  return {min, max, histogram};
}

function quantizePalette(data, limit, brightnessStats) {
  const buckets = new Map();
  for (let offset = 0; offset < data.length; offset += 4) {
    const color = compositedRgb(data, offset);
    const key = colorBucketKey(color.red, color.green, color.blue);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {key, pixels: 0, red: 0, green: 0, blue: 0, brightness: 0};
      buckets.set(key, bucket);
    }
    const brightness = heightmapImportInvert.value ? 255 - color.brightness : color.brightness;
    bucket.pixels += 1;
    bucket.red += color.red;
    bucket.green += color.green;
    bucket.blue += color.blue;
    bucket.brightness += brightness;
  }

  const totalPixels = Math.max(1, data.length / 4);
  const range = Math.max(1e-6, brightnessStats.max - brightnessStats.min);
  const maxEntries = clamp(Number(limit) || 32, 1, 128);
  const bucketList = Array.from(buckets.values()).sort((a, b) => b.pixels - a.pixels);
  const promotedKeys = new Set(Object.keys(manualAssignments.value).map(key => Number(key)).filter(Number.isFinite));
  const selectedBuckets = bucketList.slice(0, maxEntries);
  const selectedKeys = new Set(selectedBuckets.map(bucket => bucket.key));
  for (const bucket of bucketList.slice(maxEntries)) {
    if (!promotedKeys.has(bucket.key) || selectedKeys.has(bucket.key)) continue;
    selectedBuckets.push(bucket);
    selectedKeys.add(bucket.key);
  }
  const entries = selectedBuckets.map(bucket => createPaletteEntry(bucket, brightnessStats, range, totalPixels));
  const unassigned = bucketList.filter(bucket => !selectedKeys.has(bucket.key));
  const pendingPageCount = Math.ceil(unassigned.length / pendingPalettePageSize);
  pendingPalettePageCount.value = pendingPageCount;
  if (!pendingPageCount) pendingPalettePage.value = 0;
  else if (pendingPalettePage.value >= pendingPageCount) pendingPalettePage.value = pendingPageCount - 1;
  const pendingStart = pendingPalettePage.value * pendingPalettePageSize;
  return {
    entries,
    bucketCount: buckets.size,
    unassignedBuckets: unassigned.length,
    unassignedPixels: unassigned.reduce((sum, bucket) => sum + bucket.pixels, 0),
    pendingEntries: unassigned
      .slice(pendingStart, pendingStart + pendingPalettePageSize)
      .map(bucket => createPendingPaletteEntry(bucket, brightnessStats, range, totalPixels))
  };
}

function createPaletteEntry(bucket, brightnessStats, range, totalPixels) {
  const color = averagePreviewBucketColor(bucket);
  const autoHeight = automaticHeightForColor(color, brightnessStats, range);
  const manualHeight = manualAssignments.value[String(bucket.key)];
  const manual = Number.isFinite(manualHeight);
  const height = manual ? manualHeight : autoHeight;
  return {
    key: bucket.key,
    pixels: bucket.pixels,
    percent: paletteBucketPercent(bucket.pixels, totalPixels),
    hex: rgbToHex(color.red, color.green, color.blue),
    autoHeight,
    height,
    manual
  };
}

function createPendingPaletteEntry(bucket, brightnessStats, range, totalPixels) {
  const color = averagePreviewBucketColor(bucket);
  return {
    key: bucket.key,
    pixels: bucket.pixels,
    percent: paletteBucketPercent(bucket.pixels, totalPixels),
    hex: rgbToHex(color.red, color.green, color.blue),
    autoHeight: automaticHeightForColor(color, brightnessStats, range)
  };
}

function averagePreviewBucketColor(bucket) {
  return {
    red: bucket.red / bucket.pixels,
    green: bucket.green / bucket.pixels,
    blue: bucket.blue / bucket.pixels,
    brightness: bucket.brightness / bucket.pixels
  };
}

function paletteBucketPercent(pixels, totalPixels) {
  const ratio = pixels / totalPixels;
  return `${(ratio * 100).toFixed(ratio > 0.1 ? 0 : 1)}%`;
}

function drawHeightBandPreview(imageData, paletteEntries, brightnessStats) {
  const canvas = heightBandCanvas.value;
  if (!canvas) return;
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const context = canvas.getContext("2d", {willReadFrequently: true});
  if (!context) return;
  const output = context.createImageData(imageData.width, imageData.height);
  const heightByKey = new Map(paletteEntries.map(entry => [entry.key, entry.height]));
  const nearestHeightCache = new Map();
  const usePalette = shouldUsePalettePreview(paletteEntries);
  const brightnessRange = Math.max(1e-6, brightnessStats.max - brightnessStats.min);
  const samples = new Uint8Array(imageData.width * imageData.height);
  let min = Infinity;
  let max = -Infinity;
  let water = 0;
  let sum = 0;

  for (let offset = 0; offset < imageData.data.length; offset += 4) {
    const color = compositedRgb(imageData.data, offset);
    const key = colorBucketKey(color.red, color.green, color.blue);
    const height = usePalette
      ? paletteHeightForColorKey(key, color, paletteEntries, heightByKey, nearestHeightCache)
      : automaticHeightForColor({
        ...color,
        brightness: heightmapImportInvert.value ? 255 - color.brightness : color.brightness
      }, brightnessStats, brightnessRange);
    samples[offset / 4] = clamp(Math.round(height), 0, 100);
    const ramp = heightPreviewColor(height);
    output.data[offset] = ramp[0];
    output.data[offset + 1] = ramp[1];
    output.data[offset + 2] = ramp[2];
    output.data[offset + 3] = 255;
    min = Math.min(min, height);
    max = Math.max(max, height);
    if (height < 20) water += 1;
    sum += height;
  }

  context.putImageData(output, 0, 0);
  const total = Math.max(1, imageData.data.length / 4);
  heightBandStats.value = {
    min: Number.isFinite(min) ? Math.round(min) : 0,
    max: Number.isFinite(max) ? Math.round(max) : 0,
    water,
    total,
    average: Math.round((sum / total) * 10) / 10
  };
  latestHeightBandSamples = {width: imageData.width, height: imageData.height, samples};
  drawHeightDifferencePreview(latestHeightBandSamples);
}

function clearHeightDifferenceCanvas() {
  const canvas = heightDifferenceCanvas.value;
  if (canvas) {
    const context = canvas.getContext("2d", {willReadFrequently: true});
    context?.clearRect(0, 0, canvas.width, canvas.height);
  }
  heightDifferenceStats.value = null;
}

function drawHeightDifferencePreview(nextPreview) {
  const canvas = heightDifferenceCanvas.value;
  const current = props.state.currentHeightPreview;
  if (!canvas || !nextPreview?.samples?.length || !current?.samples?.length) {
    clearHeightDifferenceCanvas();
    return;
  }
  canvas.width = nextPreview.width;
  canvas.height = nextPreview.height;
  const context = canvas.getContext("2d", {willReadFrequently: true});
  if (!context) return;
  const output = context.createImageData(nextPreview.width, nextPreview.height);
  let raised = 0;
  let lowered = 0;
  let unchanged = 0;
  let maxAbs = 0;
  let maxDelta = 0;
  let sumAbs = 0;

  for (let y = 0; y < nextPreview.height; y += 1) {
    const currentY = clamp(Math.floor((y / nextPreview.height) * current.height), 0, current.height - 1);
    for (let x = 0; x < nextPreview.width; x += 1) {
      const currentX = clamp(Math.floor((x / nextPreview.width) * current.width), 0, current.width - 1);
      const nextIndex = y * nextPreview.width + x;
      const currentHeight = Number(current.samples[currentY * current.width + currentX]) || 0;
      const nextHeight = Number(nextPreview.samples[nextIndex]) || 0;
      const delta = nextHeight - currentHeight;
      const abs = Math.abs(delta);
      if (abs < 2) unchanged += 1;
      else if (delta > 0) raised += 1;
      else lowered += 1;
      if (abs > maxAbs) {
        maxAbs = abs;
        maxDelta = delta;
      }
      sumAbs += abs;
      const color = differenceHeatColor(delta);
      const offset = nextIndex * 4;
      output.data[offset] = color[0];
      output.data[offset + 1] = color[1];
      output.data[offset + 2] = color[2];
      output.data[offset + 3] = 255;
    }
  }

  context.putImageData(output, 0, 0);
  const total = Math.max(1, nextPreview.samples.length);
  heightDifferenceStats.value = {
    raised,
    lowered,
    unchanged,
    total,
    maxDelta,
    averageAbs: Math.round((sumAbs / total) * 10) / 10
  };
}

function differenceHeatColor(delta) {
  const value = clamp(Math.round(delta), -100, 100);
  const strength = clamp(Math.abs(value) / 55, 0, 1);
  if (Math.abs(value) < 2) return [42, 48, 50];
  if (value > 0) {
    return [
      Math.round(79 + 176 * strength),
      Math.round(66 + 78 * strength),
      Math.round(42 - 22 * strength)
    ];
  }
  return [
    Math.round(35 - 10 * strength),
    Math.round(80 + 112 * strength),
    Math.round(126 + 112 * strength)
  ];
}

function shouldUsePalettePreview(paletteEntries) {
  return heightmapMappingMode.value !== "grayscale" || paletteEntries.some(entry => entry.manual);
}

function paletteHeightForColorKey(key, color, paletteEntries, heightByKey, nearestHeightCache) {
  const direct = heightByKey.get(key);
  if (Number.isFinite(direct)) return direct;
  if (heightmapUnassignedStrategy.value === "nearest-palette" && paletteEntries.length) {
    if (!nearestHeightCache.has(key)) nearestHeightCache.set(key, nearestPaletteHeight(color, paletteEntries));
    return nearestHeightCache.get(key);
  }
  return heightmapUnassignedHeight.value;
}

function nearestPaletteHeight(color, paletteEntries) {
  let best = paletteEntries[0];
  let bestDistance = Infinity;
  for (const entry of paletteEntries) {
    const target = hexToRgb(entry.hex);
    const distance = colorDistance(color, target);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = entry;
    }
  }
  return best?.height ?? heightmapUnassignedHeight.value;
}

function unassignedStrategyLabel(value) {
  return heightmapUnassignedStrategyOptions.find(option => option.value === value)?.label ?? "固定高度";
}

function heightPreviewColor(height) {
  const value = clamp(Math.round(height), 0, 100);
  for (let index = 1; index < heightPreviewStops.length; index += 1) {
    const previous = heightPreviewStops[index - 1];
    const next = heightPreviewStops[index];
    if (value > next.height) continue;
    const t = clamp((value - previous.height) / Math.max(1, next.height - previous.height), 0, 1);
    return [
      Math.round(previous.color[0] + (next.color[0] - previous.color[0]) * t),
      Math.round(previous.color[1] + (next.color[1] - previous.color[1]) * t),
      Math.round(previous.color[2] + (next.color[2] - previous.color[2]) * t)
    ];
  }
  return heightPreviewStops[heightPreviewStops.length - 1].color;
}

function automaticHeightForColor(color, brightnessStats, brightnessRange) {
  if (heightmapMappingMode.value === "manual") return 0;
  if (heightmapMappingMode.value === "hue") return hueMappedHeight(color);
  if (heightmapMappingMode.value === "fmg-scheme") return nearestFmgHeight(color);
  const normalized = clamp((color.brightness - brightnessStats.min) / brightnessRange, 0, 1);
  if (heightmapMappingMode.value === "luminance") {
    const adjusted = normalized < 0.18 ? normalized * 0.7 : 0.2 + Math.pow((normalized - 0.18) / 0.82, 0.92) * 0.8;
    return scaledHeight(adjusted);
  }
  return scaledHeight(normalized);
}

function scaledHeight(normalized) {
  return Math.round(heightmapImportMin.value + clamp(normalized, 0, 1) * (heightmapImportMax.value - heightmapImportMin.value));
}

function hueMappedHeight(color) {
  const hsl = rgbToHsl(color.red, color.green, color.blue);
  if (hsl.saturation < 0.12) return scaledHeight(Math.pow(hsl.lightness, 1.25));
  const hue = hsl.hue;
  if (hue >= 185 && hue <= 255) return scaledHeight(0.04 + clamp((hsl.lightness - 0.18) / 0.7, 0, 1) * 0.16);
  if (hue >= 70 && hue < 185) return scaledHeight(0.24 + clamp(hsl.lightness, 0, 1) * 0.32);
  if (hue >= 25 && hue < 70) return scaledHeight(0.42 + clamp(hsl.lightness, 0, 1) * 0.3);
  return scaledHeight(0.52 + clamp(hsl.lightness, 0, 1) * 0.42);
}

function nearestFmgHeight(color) {
  let best = fmgHeightColorStops[0];
  let bestDistance = Infinity;
  for (const stop of fmgHeightColorStops) {
    const distance = colorDistance(color, stop.color);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = stop;
    }
  }
  return clamp(Math.round(best.height), heightmapImportMin.value, heightmapImportMax.value);
}

function selectPaletteEntry(key) {
  selectedPaletteKey.value = selectedPaletteKey.value === key ? null : key;
  drawPreview();
}

function setSelectedPaletteHeight(value) {
  assignSelectedPaletteHeight(value);
}

function assignSelectedPaletteHeight(value) {
  if (selectedPaletteKey.value === null) return;
  const height = clamp(Math.round(Number(value) || 0), 0, 100);
  manualAssignments.value = {
    ...manualAssignments.value,
    [String(selectedPaletteKey.value)]: height
  };
  drawPreview();
}

function isBatchPaletteSelected(key) {
  return batchPaletteKeys.value.includes(key);
}

function toggleBatchPaletteEntry(key, checked) {
  if (checked) {
    if (!batchPaletteKeys.value.includes(key)) batchPaletteKeys.value = [...batchPaletteKeys.value, key];
    return;
  }
  batchPaletteKeys.value = batchPaletteKeys.value.filter(item => item !== key);
}

function selectAllBatchPalette() {
  batchPaletteKeys.value = previewPalette.value.map(entry => entry.key);
}

function clearBatchPaletteSelection() {
  batchPaletteKeys.value = [];
}

function setBatchPaletteHeight(value) {
  batchAssignmentHeight.value = clamp(Math.round(Number(value) || 0), 0, 100);
  assignBatchPaletteHeight(batchAssignmentHeight.value);
}

function assignBatchPaletteHeight(value) {
  if (!batchPaletteKeys.value.length) return;
  const height = clamp(Math.round(Number(value) || 0), 0, 100);
  batchAssignmentHeight.value = height;
  const next = {...manualAssignments.value};
  for (const key of batchPaletteKeys.value) next[String(key)] = height;
  manualAssignments.value = next;
  drawPreview();
}

function clearBatchPaletteHeight() {
  if (!batchPaletteKeys.value.length) return;
  const next = {...manualAssignments.value};
  for (const key of batchPaletteKeys.value) delete next[String(key)];
  manualAssignments.value = next;
  drawPreview();
}

function trimBatchPaletteSelection() {
  if (!batchPaletteKeys.value.length) return;
  const available = new Set(previewPalette.value.map(entry => entry.key));
  batchPaletteKeys.value = batchPaletteKeys.value.filter(key => available.has(key));
}

function clearSelectedPaletteHeight() {
  if (selectedPaletteKey.value === null) return;
  const next = {...manualAssignments.value};
  delete next[String(selectedPaletteKey.value)];
  manualAssignments.value = next;
  drawPreview();
}

function applyPaletteHighlight(data, selectedKey) {
  for (let offset = 0; offset < data.length; offset += 4) {
    const color = compositedRgb(data, offset);
    const matched = colorBucketKey(color.red, color.green, color.blue) === selectedKey;
    if (matched) {
      data[offset] = clamp(data[offset] * 1.08 + 18, 0, 255);
      data[offset + 1] = clamp(data[offset + 1] * 1.08 + 18, 0, 255);
      data[offset + 2] = clamp(data[offset + 2] * 1.08 + 18, 0, 255);
    } else {
      data[offset] = data[offset] * 0.34 + 5;
      data[offset + 1] = data[offset + 1] * 0.34 + 9;
      data[offset + 2] = data[offset + 2] * 0.34 + 11;
    }
  }
}

function compositedRgb(data, offset) {
  const alpha = data[offset + 3] / 255;
  const red = Math.round(data[offset] * alpha + 255 * (1 - alpha));
  const green = Math.round(data[offset + 1] * alpha + 255 * (1 - alpha));
  const blue = Math.round(data[offset + 2] * alpha + 255 * (1 - alpha));
  return {
    red,
    green,
    blue,
    brightness: red * 0.2126 + green * 0.7152 + blue * 0.0722
  };
}

function colorBucketKey(red, green, blue) {
  return ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
}

function rgbToHex(red, green, blue) {
  return `#${hexByte(red)}${hexByte(green)}${hexByte(blue)}`;
}

function hexToRgb(hex) {
  const normalized = String(hex || "").replace("#", "");
  if (!/^[\da-f]{6}$/i.test(normalized)) return [0, 0, 0];
  return [
    Number.parseInt(normalized.slice(0, 2), 16),
    Number.parseInt(normalized.slice(2, 4), 16),
    Number.parseInt(normalized.slice(4, 6), 16)
  ];
}

function normalizeHexColor(hex) {
  const normalized = String(hex || "").trim().replace("#", "");
  return /^[\da-f]{6}$/i.test(normalized) ? `#${normalized.toLowerCase()}` : "";
}

function rgbToHsl(red, green, blue) {
  const r = clamp(red, 0, 255) / 255;
  const g = clamp(green, 0, 255) / 255;
  const b = clamp(blue, 0, 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  return {hue: hue < 0 ? hue + 360 : hue, saturation, lightness};
}

function colorDistance(color, target) {
  const dr = color.red - target[0];
  const dg = color.green - target[1];
  const db = color.blue - target[2];
  return dr * dr * 0.3 + dg * dg * 0.5 + db * db * 0.2;
}

function mappingModeLabel(value) {
  return heightmapMappingModeOptions.find(option => option.value === value)?.label || "灰度";
}

function histogramTotal(counts) {
  return Math.max(1, counts.reduce((sum, count) => sum + count, 0));
}

function sumHistogramRange(counts, start, end) {
  return counts.slice(start, end).reduce((sum, count) => sum + count, 0);
}

function histogramBinLabel(index, totalBins) {
  const start = Math.round((index / totalBins) * 255);
  const end = Math.round(((index + 1) / totalBins) * 255);
  return `${start}-${end}`;
}

function formatPercent(value) {
  return `${Math.round(clamp(value, 0, 1) * 100)}%`;
}

function formatSignedNumber(value) {
  const rounded = Math.round((Number(value) || 0) * 10) / 10;
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

function formatSignedPercent(value) {
  const rounded = Math.round((Number(value) || 0) * 100);
  return rounded > 0 ? `+${rounded}%` : `${rounded}%`;
}

function nextColorLimit(value) {
  const current = Number(value) || 32;
  return heightmapColorLimitOptions.find(option => option.value > current)?.value ?? current;
}

function hexByte(value) {
  return clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0");
}

function loadPreviewImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("图片读取失败"));
    };
    image.src = url;
  });
}

function downloadJsonText(filename, text) {
  const blob = new Blob([text], {type: "application/json;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noreferrer";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function safeFilePart(value) {
  return String(value || "heightmap")
    .replace(/\.[^.]+$/, "")
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72) || "heightmap";
}

function startWorkbenchDrag(event) {
  if (event.button !== 0 || event.target.closest("button")) return;
  event.preventDefault();
  const view = document.defaultView || window;
  workbenchDragSession?.cancel("restart");
  const captureTarget = event.currentTarget;
  const positionBefore = {...workbenchPosition.value};
  dragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    startLeft: workbenchPosition.value.left,
    startTop: workbenchPosition.value.top
  };
  captureTarget?.setPointerCapture?.(event.pointerId);
  workbenchDragSession = beginDirectManipulationSession({
    kind: "height-workbench",
    pointerId: event.pointerId,
    captureTarget,
    scopeElement: captureTarget?.closest?.(".floating-panel") || null,
    onRollback: () => {
      workbenchPosition.value = positionBefore;
    },
    onCleanup: () => {
      dragState = null;
      removeDragListeners();
      captureTarget?.removeEventListener?.("lostpointercapture", stopWorkbenchDrag);
      workbenchDragSession = null;
    }
  });
  view.addEventListener("pointermove", onWorkbenchDrag);
  view.addEventListener("pointerup", stopWorkbenchDrag);
  view.addEventListener("pointercancel", stopWorkbenchDrag);
  captureTarget?.addEventListener?.("lostpointercapture", stopWorkbenchDrag);
}

function onWorkbenchDrag(event) {
  if (!dragState) return;
  const view = document.defaultView || window;
  const nextLeft = dragState.startLeft + event.clientX - dragState.startX;
  const nextTop = dragState.startTop + event.clientY - dragState.startY;
  workbenchPosition.value = {
    left: clamp(nextLeft, 8, Math.max(8, (view.innerWidth || 1024) - 468)),
    top: clamp(nextTop, 8, Math.max(8, (view.innerHeight || 768) - 260))
  };
}

function stopWorkbenchDrag(event) {
  if (!dragState || !workbenchDragSession) return;
  if (event?.pointerId !== undefined && event.pointerId !== dragState.pointerId) return;
  workbenchDragSession.finish(event?.type === "pointerup" ? "pointerup" : event?.type || "cancel", event);
}

function removeDragListeners() {
  const view = document.defaultView || window;
  view.removeEventListener("pointermove", onWorkbenchDrag);
  view.removeEventListener("pointerup", stopWorkbenchDrag);
  view.removeEventListener("pointercancel", stopWorkbenchDrag);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatHeightRange(value) {
  if (typeof value !== "string" || value === "none") return value || "none";
  const parts = value.split("..").map(part => Number(part));
  if (parts.length !== 2 || parts.some(part => !Number.isFinite(part))) return value;
  return `${formatHeight(parts[0], unitPreferences.value)} .. ${formatHeight(parts[1], unitPreferences.value)}`;
}

function formatSignedHeightDelta(value) {
  if (typeof value !== "string" || value === "none") return value || "none";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value;
  const formatted = formatHeight(Math.abs(numeric), unitPreferences.value, {abs: true});
  return numeric > 0 ? `+${formatted}` : numeric < 0 ? `-${formatted}` : formatted;
}

function formatDerivedStaleSystems(systems) {
  if (!Array.isArray(systems) || !systems.length) return "无";
  const preview = systems.slice(0, 3).map(system => derivedSystemLabels[system] || "相关内容").join("、");
  return `${systems.length} 项：${preview}${systems.length > 3 ? "等" : ""}`;
}

</script>
