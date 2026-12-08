const CARD_VERSION = "2026.05.05-1";
const SECTION_DEFINITIONS = [
  {
    key: "total_queries",
    label: "Total Queries",
    defaultIcon: "mdi:web",
    accent: "blue",
    defaultUrl: "/queries",
  },
  {
    key: "blocked_queries",
    label: "Queries Blocked",
    defaultIcon: "mdi:hand-back-right",
    accent: "red",
    defaultUrl: "/queries?upstream=blocklist",
  },
  {
    key: "percentage_blocked",
    label: "Percentage Blocked",
    defaultIcon: "mdi:chart-pie",
    accent: "orange",
    defaultUrl: "/queries?upstream=blocklist",
  },
  {
    key: "total_domains",
    label: "Domains on Lists",
    defaultIcon: "mdi:playlist-check",
    accent: "green",
    defaultUrl: "/groups-domains",
  },
];

const ACCENT_STYLES = {
  blue: {
    bg: "#2fa8df",
    bgEnd: "#39b8ee",
    footer: "rgba(0, 0, 0, 0.16)",
    shadow: "rgba(14, 102, 155, 0.35)",
  },
  red: {
    bg: "#e24c39",
    bgEnd: "#ee5d49",
    footer: "rgba(0, 0, 0, 0.16)",
    shadow: "rgba(136, 35, 28, 0.35)",
  },
  orange: {
    bg: "#efa12a",
    bgEnd: "#f9ae37",
    footer: "rgba(0, 0, 0, 0.16)",
    shadow: "rgba(142, 92, 18, 0.35)",
  },
  green: {
    bg: "#069d55",
    bgEnd: "#07ae60",
    footer: "rgba(0, 0, 0, 0.16)",
    shadow: "rgba(8, 92, 54, 0.35)",
  },
};

function getDefaultConfig() {
  return {
    type: "custom:pi-hole-slim-card",
    title: "",
    pi_hole_url: "",
    status_switch: "",
    transparent_background: false,
    size: "large",
    sub_entity_size: "small",
    sections: SECTION_DEFINITIONS.map((section) => ({
      key: section.key,
      entity: "",
      unit: "",
      sub_entity: "",
      sub_unit: "",
      name: section.label,
      icon: section.defaultIcon,
      url: section.defaultUrl,
    })),
  };
}

function normalizeConfig(config) {
  const providedSections = Array.isArray(config?.sections) ? config.sections : [];

  return {
    ...getDefaultConfig(),
    ...(config || {}),
    type: "custom:pi-hole-slim-card",
    title: config?.title ?? "",
    pi_hole_url: config?.pi_hole_url ?? "",
    status_switch: String(config?.status_switch ?? "").trim(),
    transparent_background: Boolean(config?.transparent_background),
    size: config?.size === "compact" ? "compact" : "large",
    sub_entity_size: ["medium", "large"].includes(config?.sub_entity_size) ? config.sub_entity_size : "small",
    sections: SECTION_DEFINITIONS.map((definition) => {
      const provided = providedSections.find((section) => section?.key === definition.key) || {};
      return {
        key: definition.key,
        entity: String(provided.entity ?? "").trim(),
        unit: provided.unit || "",
        sub_entity: String(provided.sub_entity ?? "").trim(),
        sub_unit: provided.sub_unit || "",
        name: provided.name || definition.label,
        icon: provided.icon || definition.defaultIcon,
        url: provided.url ?? definition.defaultUrl,
      };
    }),
  };
}

class PiHoleSlimCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tileElements = new Map();
    this._actionButtons = new WeakSet();
    this._rendered = false;
  }

  static getConfigElement() {
    return document.createElement("pi-hole-slim-card-editor");
  }

  static getStubConfig() {
    return getDefaultConfig();
  }

  setConfig(config) {
    this._config = normalizeConfig(config);
    this._renderConfig();
    this._updateStates();
    if (this.isConnected) this._bindActionHandlers();
  }

  set hass(hass) {
    const previousHass = this._hass;
    this._hass = hass;
    this._updateStates(previousHass);
  }

  connectedCallback() {
    if (this._config) this._bindActionHandlers();
  }

  getCardSize() {
    return 2;
  }

  _formatNumber(value, options = {}) {
    if (!Number.isFinite(value)) return "--";
    return new Intl.NumberFormat(undefined, options).format(value);
  }

  _formatStateValue(definition, stateObj, unitOverride = "") {
    if (!stateObj) return "--";

    const raw = stateObj.state;
    if (raw === "unknown" || raw === "unavailable" || raw === "" || raw == null) {
      return "--";
    }

    const numericValue = Number(raw);
    const unit = unitOverride || stateObj.attributes?.unit_of_measurement || "";

    if (!Number.isFinite(numericValue)) {
      return this._hass?.formatEntityState?.(stateObj) ?? String(raw);
    }

    if (definition.key === "percentage_blocked") {
      const suffix = unit || "%";
      return `${this._formatNumber(numericValue, {
        minimumFractionDigits: numericValue % 1 === 0 ? 0 : 1,
        maximumFractionDigits: 2,
      })}${suffix}`;
    }

    const formatted = this._formatNumber(numericValue, {
      maximumFractionDigits: Number.isInteger(numericValue) ? 0 : 2,
    });

    return `${formatted}${unit ? ` ${unit}` : ""}`;
  }

  _formatFooterStateValue(stateObj, unitOverride = "") {
    if (!stateObj) return "";

    const raw = stateObj.state;
    if (raw === "unknown" || raw === "unavailable" || raw === "" || raw == null) {
      return "";
    }

    const numericValue = Number(raw);
    const unit = unitOverride || stateObj.attributes?.unit_of_measurement || "";

    if (!Number.isFinite(numericValue)) {
      return this._hass?.formatEntityState?.(stateObj) ?? String(raw);
    }

    const formatted = this._formatNumber(numericValue, {
      maximumFractionDigits: Number.isInteger(numericValue) ? 0 : 2,
    });

    return `${formatted}${unit ? ` ${unit}` : ""}`;
  }

  _openMoreInfo(entityId) {
    if (!entityId) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId },
      }),
    );
  }

  _resolveSectionUrl(sectionConfig) {
    const baseUrl = String(this._config?.pi_hole_url || "").trim();
    const configuredUrl = String(sectionConfig?.url || "").trim();
    if (/[\t\r\n\\]/.test(configuredUrl) || configuredUrl.startsWith("//")) return "";

    try {
      if (/^https?:\/\//i.test(configuredUrl)) return new URL(configuredUrl).href;
      if (!/^https?:\/\//i.test(baseUrl) || /[\t\r\n\\]/.test(baseUrl)) return "";

      const base = new URL(baseUrl);
      if (!configuredUrl) return base.href;

      base.pathname = `${base.pathname.replace(/\/+$/, "")}/`;
      base.search = "";
      base.hash = "";
      const resolved = new URL(configuredUrl.replace(/^\//, ""), base);
      return resolved.protocol === base.protocol && resolved.origin === base.origin ? resolved.href : "";
    } catch {
      return "";
    }
  }

  _bindActionHandlers() {
    const buttons = Array.from(this._tileElements.values())
      .flatMap(({ mainButton, footerButton }) => [mainButton, footerButton])
      .filter((button) => button.dataset.holdUrl || this._actionButtons.has(button));
    if (!buttons.length) return;

    const tag = "action-handler";
    if (!customElements.get(tag)) {
      this._actionHandlerReady ??= customElements.whenDefined(tag).then(() => {
        if (this.isConnected) this._bindActionHandlers();
      });
      return;
    }

    let handler = document.body.querySelector(tag);
    if (!handler) handler = document.body.appendChild(document.createElement(tag));
    if (typeof handler.bind !== "function") return;

    for (const button of buttons) {
      handler.bind(button, { hasHold: Boolean(button.dataset.holdUrl), hasDoubleClick: false });
      this._actionButtons.add(button);
    }
  }

  _createSectionElement(definition) {
    const tile = document.createElement("div");
    tile.innerHTML = `
      <div class="tile tile--${definition.accent}">
        <button class="tile__main" type="button">
          <div class="tile__body">
            <div class="tile__label"></div>
            <div class="tile__value"></div>
            <ha-icon class="tile__icon"></ha-icon>
          </div>
        </button>
        <button class="tile__footer" type="button" data-click-area="footer">
          <span class="tile__footer-text"></span>
          <ha-icon class="tile__arrow" icon="mdi:arrow-right-circle"></ha-icon>
        </button>
      </div>
    `;

    const root = tile.firstElementChild;
    const mainButton = root.querySelector(".tile__main");
    const footerButton = root.querySelector(".tile__footer");

    for (const button of [mainButton, footerButton]) {
      button.addEventListener("keydown", (event) => {
        // Let the button synthesize a click without running HA's pointer hold handler.
        if (event.key === "Enter" || event.key === " ") event.stopImmediatePropagation();
      }, true);
      button.addEventListener("click", (event) => {
        if (event.detail !== 0 && this._actionButtons.has(button)) return;
        event.stopImmediatePropagation();
        this._openMoreInfo(button.dataset.entity);
      }, true);
      button.addEventListener("action", (event) => {
        event.stopPropagation();
        if (button.disabled) return;
        if (event.detail?.action === "tap") {
          this._openMoreInfo(button.dataset.entity);
        } else if (event.detail?.action === "hold" && button.dataset.holdUrl) {
          window.open(button.dataset.holdUrl, "_blank", "noopener");
        }
      });
    }

    const accent = ACCENT_STYLES[definition.accent];
    root.style.setProperty("--tile-bg", accent.bg);
    root.style.setProperty("--tile-bg-end", accent.bgEnd);
    root.style.setProperty("--tile-footer", accent.footer);
    root.style.setProperty("--tile-shadow", accent.shadow);

    this._tileElements.set(definition.key, {
      root,
      mainButton,
      footerButton,
      label: root.querySelector(".tile__label"),
      value: root.querySelector(".tile__value"),
      icon: root.querySelector(".tile__icon"),
      footerText: root.querySelector(".tile__footer-text"),
    });

    return root;
  }

  _updateStates(previousHass) {
    if (!this._rendered) return;
    const states = this._hass?.states;
    const previousStates = previousHass?.states;
    const languageChanged = previousHass?.language !== this._hass?.language;
    const statusEntity = this._config.status_switch;
    const status = states?.[statusEntity]?.state;
    if (!previousHass || status !== previousStates?.[statusEntity]?.state) {
      this._cardElement.classList.toggle("card--status-dimmed", status === "off" || status === "unavailable");
    }

    this._config.sections.forEach((section, index) => {
      const elements = this._tileElements.get(section.key);
      const state = states?.[section.entity];
      if (!previousHass || languageChanged || state !== previousStates?.[section.entity]) {
        const value = this._formatStateValue(SECTION_DEFINITIONS[index], state, section.unit);
        if (elements.value.textContent !== value) elements.value.textContent = value;
      }

      const subState = states?.[section.sub_entity];
      if (!previousHass || languageChanged || subState !== previousStates?.[section.sub_entity]) {
        const footerText = section.entity
          ? this._formatFooterStateValue(subState, section.sub_unit) || "Tap for details"
          : "Choose an entity";
        if (elements.footerText.textContent !== footerText) elements.footerText.textContent = footerText;
      }
    });
  }

  _renderStructure() {
    if (this._rendered || !this.shadowRoot) return;

    this.shadowRoot.innerHTML = `
      <ha-card>
        <div class="card">
          <div class="card__title" hidden></div>
          <div class="grid"></div>
        </div>
      </ha-card>
      <style>
        :host {
          display: block;
        }

        ha-card {
          overflow: hidden;
          border-radius: 22px;
          background: var(--pi-hole-slim-card-background, var(--ha-card-background, var(--card-background-color, #111827)));
        }

        ha-card.transparent {
          background: transparent;
          backdrop-filter: none;
          -webkit-backdrop-filter: none;
          box-shadow: none;
        }

        .card {
          display: grid;
          gap: 14px;
          padding: 16px;
          transition: opacity 180ms ease;
        }

        .card--status-dimmed {
          opacity: 0.34;
        }

        .card__title {
          font-size: 13px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--secondary-text-color);
        }

        .grid {
          display: grid;
          gap: 14px;
          grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr));
        }

        .tile {
          position: relative;
          display: grid;
          grid-template-rows: 1fr auto;
          min-height: 196px;
          border-radius: 20px;
          color: #081017;
          background: linear-gradient(135deg, var(--tile-bg), var(--tile-bg-end));
          box-shadow: 0 18px 32px -24px var(--tile-shadow);
          overflow: hidden;
        }

        .tile:hover {
          transform: translateY(-1px);
          box-shadow: 0 20px 36px -22px var(--tile-shadow);
          filter: saturate(1.04);
        }

        .tile__main,
        .tile__footer {
          padding: 0;
          border: none;
          color: inherit;
          text-align: left;
          cursor: pointer;
          background: transparent;
          font: inherit;
          user-select: none;
          -webkit-user-select: none;
          -webkit-touch-callout: none;
        }

        .tile__main:focus-visible,
        .tile__footer:focus-visible {
          outline: 3px solid rgba(255, 255, 255, 0.7);
          outline-offset: -3px;
        }

        .tile--disabled {
          cursor: default;
          filter: grayscale(0.12) saturate(0.7);
          opacity: 0.78;
        }

        .tile__main:disabled,
        .tile__footer:disabled {
          cursor: default;
        }

        .tile__body {
          position: relative;
          display: grid;
          align-content: space-between;
          gap: 16px;
          padding: 20px 20px 12px;
          min-height: 0;
          pointer-events: none;
        }

        .tile__label {
          position: relative;
          z-index: 1;
          font-size: clamp(13px, 1.6vw, 17px);
          line-height: 1.1;
          font-weight: 800;
          letter-spacing: 0.01em;
          text-transform: none;
        }

        .tile__value {
          position: relative;
          z-index: 1;
          font-size: clamp(2rem, 5vw, 3.6rem);
          line-height: 0.95;
          font-weight: 900;
          letter-spacing: -0.04em;
          text-wrap: balance;
          overflow-wrap: anywhere;
        }

        .tile__icon {
          position: absolute;
          right: -67px;
          top: 50%;
          transform: translateY(-50%);
          --mdc-icon-size: 19.6rem;
          width: 19.6rem;
          height: 19.6rem;
          opacity: 0.13;
          pointer-events: none;
        }

        .tile__footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          width: 100%;
          min-height: 34px;
          padding: 7px 16px 8px;
          background: var(--tile-footer);
        }

        .tile__footer-text {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 0.95rem;
          font-weight: 700;
          line-height: 1.1;
          opacity: 0.72;
          pointer-events: none;
        }

        .tile__arrow {
          flex: 0 0 auto;
          opacity: 0.58;
          pointer-events: none;
        }

        .card--compact .tile {
          min-height: 118px;
        }

        .card--compact .tile__body {
          gap: 10px;
          padding: 14px 16px 8px;
        }

        .card--compact .tile__value {
          font-size: clamp(1.65rem, 4vw, 2.2rem);
        }

        .card--compact .tile__icon {
          right: -56px;
          top: 50%;
          transform: translateY(-50%);
          --mdc-icon-size: 15.4rem;
          width: 15.4rem;
          height: 15.4rem;
          opacity: 0.12;
        }

        .card--compact .tile__footer {
          min-height: 24px;
          padding: 5px 12px 6px;
        }

        .card--compact .tile__footer-text {
          font-size: 0.82rem;
        }

        .card--sub-entity-medium .tile__footer-text {
          font-size: 1.425rem;
        }

        .card--sub-entity-large .tile__footer-text {
          font-size: 1.9rem;
        }

        .card--compact.card--sub-entity-medium .tile__footer-text {
          font-size: 1.23rem;
        }

        .card--compact.card--sub-entity-large .tile__footer-text {
          font-size: 1.64rem;
        }

        @media (max-width: 480px) {
          .card {
            padding: 12px;
            gap: 12px;
          }

          .grid {
            gap: 12px;
            grid-template-columns: repeat(auto-fit, minmax(min(160px, 100%), 1fr));
          }

          .tile {
            min-height: 168px;
          }

          .tile__body {
            padding: 16px 16px 10px;
          }

          .tile__footer {
            min-height: 32px;
            padding: 6px 12px 7px;
          }

          .card--compact .tile {
            min-height: 108px;
          }
        }

        @media (max-width: 450px) {
          .grid {
            grid-template-columns: 1fr;
          }
        }
      </style>
    `;

    this._haCard = this.shadowRoot.querySelector("ha-card");
    this._cardElement = this.shadowRoot.querySelector(".card");
    this._titleElement = this.shadowRoot.querySelector(".card__title");
    this._gridElement = this.shadowRoot.querySelector(".grid");

    SECTION_DEFINITIONS.forEach((definition) => {
      this._gridElement.appendChild(this._createSectionElement(definition));
    });

    this._rendered = true;
  }

  _renderConfig() {
    this._renderStructure();

    const title = String(this._config.title).trim();
    const sizeClass = this._config.size === "compact" ? "card--compact" : "card--large";
    this._haCard.classList.toggle("transparent", this._config.transparent_background);
    this._cardElement.className = `card ${sizeClass} card--sub-entity-${this._config.sub_entity_size}`;
    this._titleElement.hidden = !title;
    this._titleElement.textContent = title;

    for (const section of this._config.sections) {
      const elements = this._tileElements.get(section.key);
      const disabled = !section.entity;
      const holdUrl = disabled ? "" : this._resolveSectionUrl(section);
      elements.root.classList.toggle("tile--disabled", disabled);
      elements.label.textContent = section.name;
      elements.icon.setAttribute("icon", section.icon);
      elements.mainButton.dataset.entity = section.entity;
      elements.footerButton.dataset.entity = section.sub_entity || section.entity;
      for (const button of [elements.mainButton, elements.footerButton]) {
        button.dataset.holdUrl = holdUrl;
        button.disabled = disabled;
      }
    }
  }
}

class PiHoleSlimCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._initialized = false;
  }

  setConfig(config) {
    this._config = normalizeConfig(config);
    this._renderIfNeeded();
    this._syncValues();
    this._syncHass();
  }

  set hass(hass) {
    this._hass = hass;
    this._syncHass();
  }

  _emitConfig() {
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: true,
        composed: true,
        detail: { config: this._config },
      }),
    );
  }

  _getEventValue(event) {
    if (Object.hasOwn(event?.detail || {}, "value")) {
      return event.detail.value ?? "";
    }

    return event?.target?.value ?? "";
  }

  _updateTitle(value) {
    this._config = {
      ...this._config,
      title: value,
    };
    this._emitConfig();
  }

  _updatePiHoleUrl(value) {
    this._config = {
      ...this._config,
      pi_hole_url: value,
    };
    this._emitConfig();
  }

  _updateStatusSwitch(value) {
    this._config = {
      ...this._config,
      status_switch: value,
    };
    this._emitConfig();
  }

  _updateTransparentBackground(value) {
    this._config = {
      ...this._config,
      transparent_background: Boolean(value),
    };
    this._emitConfig();
  }

  _updateSection(key, field, value) {
    this._config = {
      ...this._config,
      sections: this._config.sections.map((section) => {
        if (section.key !== key) return section;
        return {
          ...section,
          [field]: value,
        };
      }),
    };
    this._emitConfig();
  }

  _updateSize(value) {
    this._config = {
      ...this._config,
      size: value === "compact" ? "compact" : "large",
    };
    this._emitConfig();
  }

  _updateSubEntitySize(value) {
    this._config = {
      ...this._config,
      sub_entity_size: ["medium", "large"].includes(value) ? value : "small",
    };
    this._emitConfig();
  }

  _renderIfNeeded() {
    if (!this.shadowRoot || this._initialized) return;

    this.shadowRoot.innerHTML = `
      <div class="editor">
        <ha-textfield id="title" label="Card Title (Optional)"></ha-textfield>
        <div class="editor-section">
          <div class="editor-section__title">Pi-Hole Settings</div>
          <ha-textfield id="pi_hole_url" label="Pi-Hole Base URL"></ha-textfield>
          <ha-selector id="status_switch"></ha-selector>
        </div>
        <div class="editor-section">
          <div class="editor-section__title">Card Settings</div>
          <ha-selector id="size"></ha-selector>
          <ha-selector id="sub_entity_size"></ha-selector>
          <ha-selector id="transparent_background"></ha-selector>
        </div>
        <div class="editor-section">
          <div class="editor-section__title">Widgets</div>
          ${SECTION_DEFINITIONS.map((definition) => `
            <ha-expansion-panel outlined>
              <div slot="header" class="panel-header">
                <span class="panel-header__title" data-panel-title="${definition.key}">${definition.label}</span>
              </div>
              <div class="panel-grid">
                <div class="field-label">Source Entity</div>
                <ha-selector
                  data-key="${definition.key}"
                  data-field="entity"
                  data-selector-type="entity"
                ></ha-selector>
                <ha-textfield
                  data-key="${definition.key}"
                  data-field="unit"
                  label="Unit Override"
                ></ha-textfield>
                <div class="field-label">Sub Entity</div>
                <ha-selector
                  data-key="${definition.key}"
                  data-field="sub_entity"
                  data-selector-type="sub_entity"
                ></ha-selector>
                <ha-textfield
                  data-key="${definition.key}"
                  data-field="sub_unit"
                  label="Unit Override"
                ></ha-textfield>
                <div class="field-label">Card</div>
                <ha-textfield
                  data-key="${definition.key}"
                  data-field="name"
                  label="Label Override"
                ></ha-textfield>
                <ha-selector
                  data-key="${definition.key}"
                  data-field="icon"
                  data-selector-type="icon"
                ></ha-selector>
                <ha-textfield
                  data-key="${definition.key}"
                  data-field="url"
                  label="Tile URL (Relative To Pi-Hole URL)"
                ></ha-textfield>
              </div>
            </ha-expansion-panel>
          `).join("")}
        </div>
        <div class="editor-version">Editor bundle ${CARD_VERSION}</div>
      </div>
      <style>
        .editor {
          display: grid;
          gap: 16px;
          padding: 8px 0;
        }

        .editor-section {
          display: grid;
          gap: 12px;
        }

        .editor-section__title {
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--secondary-text-color);
        }

        ha-expansion-panel {
          --expansion-panel-content-padding: 0 0 12px 0;
        }

        .panel-header {
          display: flex;
          align-items: center;
          width: 100%;
        }

        .panel-header__title {
          font-size: 13px;
          font-weight: 700;
        }

        .panel-grid {
          display: grid;
          gap: 12px;
          padding-top: 10px;
        }

        .field-label {
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--secondary-text-color);
        }

        .editor-version {
          font-size: 12px;
          color: var(--secondary-text-color);
          opacity: 0.8;
          text-align: right;
        }
      </style>
    `;

    this._titleField = this.shadowRoot.querySelector("#title");
    this._piHoleUrlField = this.shadowRoot.querySelector("#pi_hole_url");
    this._statusSwitchField = this.shadowRoot.querySelector("#status_switch");
    this._sizeField = this.shadowRoot.querySelector("#size");
    this._subEntitySizeField = this.shadowRoot.querySelector("#sub_entity_size");
    this._transparentBackgroundField = this.shadowRoot.querySelector("#transparent_background");
    this._fields = Array.from(this.shadowRoot.querySelectorAll("[data-field]"));

    if (this._titleField) {
      this._titleField.addEventListener("input", (event) => {
        this._updateTitle(this._getEventValue(event));
      });
    }

    if (this._piHoleUrlField) {
      this._piHoleUrlField.addEventListener("input", (event) => {
        this._updatePiHoleUrl(this._getEventValue(event));
      });
    }

    if (this._statusSwitchField) {
      this._statusSwitchField.selector = { entity: { domain: ["switch", "binary_sensor", "input_boolean"] } };
      this._statusSwitchField.label = "";
      this._statusSwitchField.required = false;
      this._statusSwitchField.clearable = true;
      this._statusSwitchField.addEventListener("value-changed", (event) => {
        this._updateStatusSwitch(this._getEventValue(event));
      });
    }

    if (this._sizeField) {
      this._sizeField.selector = {
        select: {
          mode: "dropdown",
          options: [
            { value: "large", label: "Large" },
            { value: "compact", label: "Compact" },
          ],
        },
      };
      this._sizeField.label = "Tile Height";
      this._sizeField.addEventListener("value-changed", (event) => {
        this._updateSize(this._getEventValue(event));
      });
    }

    if (this._subEntitySizeField) {
      this._subEntitySizeField.selector = {
        select: {
          mode: "dropdown",
          options: [
            { value: "small", label: "Small" },
            { value: "medium", label: "Medium" },
            { value: "large", label: "Large" },
          ],
        },
      };
      this._subEntitySizeField.label = "Sub Entity Text Size";
      this._subEntitySizeField.addEventListener("value-changed", (event) => {
        this._updateSubEntitySize(this._getEventValue(event));
      });
    }

    if (this._transparentBackgroundField) {
      this._transparentBackgroundField.selector = { boolean: {} };
      this._transparentBackgroundField.label = "Transparent Background";
      this._transparentBackgroundField.addEventListener("value-changed", (event) => {
        this._updateTransparentBackground(this._getEventValue(event));
      });
    }

    this._configureSelectors();

    this._fields.forEach((field) => {
      const eventName = field.tagName.toLowerCase() === "ha-selector" ? "value-changed" : "input";
      field.addEventListener(eventName, (event) => {
        this._updateSection(field.dataset.key, field.dataset.field, this._getEventValue(event));
      });
    });

    this._initialized = true;
  }

  _configureSelectors() {
    this.shadowRoot.querySelectorAll('[data-selector-type="entity"]').forEach((field) => {
      field.selector = { entity: {} };
      field.label = "";
      field.required = false;
      field.clearable = true;
    });

    this.shadowRoot.querySelectorAll('[data-selector-type="icon"]').forEach((field) => {
      field.selector = { icon: {} };
      field.label = "";
    });

    this.shadowRoot.querySelectorAll('[data-selector-type="sub_entity"]').forEach((field) => {
      field.selector = { entity: {} };
      field.label = "";
      field.required = false;
      field.clearable = true;
    });
  }

  _syncHass() {
    if (!this._hass || !this.shadowRoot) return;

    if (this._titleField) {
      this._titleField.hass = this._hass;
    }

    if (this._piHoleUrlField) {
      this._piHoleUrlField.hass = this._hass;
    }

    if (this._statusSwitchField) {
      this._statusSwitchField.hass = this._hass;
    }

    if (this._sizeField) {
      this._sizeField.hass = this._hass;
    }

    if (this._subEntitySizeField) {
      this._subEntitySizeField.hass = this._hass;
    }

    if (this._transparentBackgroundField) {
      this._transparentBackgroundField.hass = this._hass;
    }

    this._fields?.forEach((field) => {
      field.hass = this._hass;
    });
  }

  _syncValues() {
    if (!this._config || !this.shadowRoot) return;

    if (this._titleField && this._titleField.value !== this._config.title) {
      this._titleField.value = this._config.title || "";
    }

    if (this._piHoleUrlField && this._piHoleUrlField.value !== this._config.pi_hole_url) {
      this._piHoleUrlField.value = this._config.pi_hole_url || "";
    }

    if (this._statusSwitchField && this._statusSwitchField.value !== this._config.status_switch) {
      this._statusSwitchField.value = this._config.status_switch || "";
    }

    if (this._sizeField && this._sizeField.value !== this._config.size) {
      this._sizeField.value = this._config.size || "large";
    }

    if (this._subEntitySizeField && this._subEntitySizeField.value !== this._config.sub_entity_size) {
      this._subEntitySizeField.value = this._config.sub_entity_size || "small";
    }

    if (
      this._transparentBackgroundField
      && this._transparentBackgroundField.value !== this._config.transparent_background
    ) {
      this._transparentBackgroundField.value = this._config.transparent_background;
    }

    this._fields?.forEach((field) => {
      const section = this._config.sections.find((item) => item.key === field.dataset.key);
      const nextValue = section?.[field.dataset.field] ?? "";
      if (field.value !== nextValue) {
        field.value = nextValue;
      }
    });

    SECTION_DEFINITIONS.forEach((definition) => {
      const titleEl = this.shadowRoot.querySelector(`[data-panel-title="${definition.key}"]`);
      const section = this._config.sections.find((item) => item.key === definition.key);
      const nextTitle = section?.name || definition.label;

      if (titleEl && titleEl.textContent !== nextTitle) {
        titleEl.textContent = nextTitle;
      }
    });
  }
}

if (!customElements.get("pi-hole-slim-card")) {
  customElements.define("pi-hole-slim-card", PiHoleSlimCard);
}

if (!customElements.get("pi-hole-slim-card-editor")) {
  customElements.define("pi-hole-slim-card-editor", PiHoleSlimCardEditor);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "pi-hole-slim-card",
  name: "Pi-hole Slim Card",
  description: "Pi-hole style four-stat card with a built-in visual editor.",
});
