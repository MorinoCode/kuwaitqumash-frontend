import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Tag, Plus, Check, Loader2 } from "lucide-react";
import { TAG_COLOR_PRESETS } from "./tagColors";
import "./CustomerTagPicker.css";

const CustomerTagPicker = React.memo(
  ({
    tags = [],
    selectedTagIds = [],
    onChange,
    onCreateTag = null,
    onPendingTagChange = null,
    isCreating = false,
    theme = "dark",
    label = null,
    showCounts = false,
    maxTags = 15,
  }) => {
    const { t } = useTranslation();
    const [showCreate, setShowCreate] = useState(false);
    const [newName, setNewName] = useState("");
    const [newColor, setNewColor] = useState(TAG_COLOR_PRESETS[0]);

    const notifyPending = (nameVal, colorVal) => {
      if (!onPendingTagChange) return;
      const trimmed = String(nameVal || "").trim();
      onPendingTagChange(trimmed ? { name: trimmed, color: colorVal } : null);
    };

    const selectedSet = useMemo(
      () => new Set((selectedTagIds || []).map((id) => Number(id))),
      [selectedTagIds],
    );

    const toggleTag = (tagId) => {
      const numericId = Number(tagId);
      if (selectedSet.has(numericId)) {
        onChange((selectedTagIds || []).filter((id) => Number(id) !== numericId));
      } else {
        if (selectedSet.size >= maxTags) return;
        onChange([...(selectedTagIds || []), numericId]);
      }
    };

    const handleInlineCreate = async () => {
      const cleanName = newName.trim();
      if (!cleanName || !onCreateTag || isCreating) return;
      try {
        const res = await onCreateTag({ name: cleanName, color: newColor });
        const createdTag = res?.data || res;
        if (createdTag?.id && !selectedSet.has(Number(createdTag.id))) {
          if (selectedSet.size < maxTags) {
            onChange([...(selectedTagIds || []), Number(createdTag.id)]);
          }
        }
        setNewName("");
        notifyPending("", newColor);
        setShowCreate(false);
      } catch {
        // Error toast is handled by mutation hook
      }
    };

    const handleInlineKeyDown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        handleInlineCreate();
      }
    };

    return (
      <div className={`customer-tag-picker customer-tag-picker--${theme}`}>
        <div className="customer-tag-picker__header">
          <span className="customer-tag-picker__label">
            <Tag size={14} />
            {label || t("customer_tags", "Customer Tags")}
          </span>
          {onCreateTag ? (
            <button
              type="button"
              className="customer-tag-picker__add-toggle"
              onClick={() => setShowCreate((prev) => !prev)}
            >
              <Plus size={14} />
              {t("add_tag", "New Tag")}
            </button>
          ) : null}
        </div>

        <div className="customer-tag-picker__chips">
          {tags.length === 0 ? (
            <span className="customer-tag-picker__empty">
              {t("no_tags_yet", "No tags yet")}
            </span>
          ) : (
            tags.map((tag) => {
              const active = selectedSet.has(Number(tag.id));
              const safeColor = /^#[0-9A-Fa-f]{6}$/.test(tag.color || "")
                ? tag.color
                : "#0ea5e9";
              return (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTag(tag.id)}
                  className={`customer-tag-chip ${
                    active ? "customer-tag-chip--selected" : ""
                  }`}
                  style={{
                    "--tag-color": safeColor,
                    borderColor: active ? safeColor : `${safeColor}55`,
                    backgroundColor: active ? `${safeColor}29` : `${safeColor}12`,
                  }}
                >
                  <span
                    className="customer-tag-chip__dot"
                    style={{ backgroundColor: safeColor }}
                  />
                  <span className="customer-tag-chip__name">{tag.name}</span>
                  {showCounts && tag.customer_count != null ? (
                    <span className="customer-tag-chip__count">
                      {tag.customer_count}
                    </span>
                  ) : null}
                  {active ? (
                    <Check size={12} className="customer-tag-chip__check" />
                  ) : null}
                </button>
              );
            })
          )}
        </div>

        {showCreate && onCreateTag ? (
          <div className="customer-tag-picker__creator">
            <div className="customer-tag-picker__creator-row">
              <input
                type="text"
                className="customer-tag-picker__input"
                placeholder={t("tag_name_placeholder", "e.g. Tailor, Eid, Silk...")}
                value={newName}
                maxLength={40}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewName(val);
                  notifyPending(val, newColor);
                }}
                onKeyDown={handleInlineKeyDown}
              />
              <button
                type="button"
                className="customer-tag-picker__save-btn"
                disabled={!newName.trim() || isCreating}
                onClick={handleInlineCreate}
              >
                {isCreating ? (
                  <Loader2 size={14} className="customer-tag-picker__spin" />
                ) : (
                  <Plus size={14} />
                )}
                {t("add", "Add")}
              </button>
            </div>
            <div className="customer-tag-picker__colors">
              {TAG_COLOR_PRESETS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Color ${swatch}`}
                  aria-pressed={newColor === swatch}
                  onClick={() => {
                    setNewColor(swatch);
                    notifyPending(newName, swatch);
                  }}
                  className={`customer-tag-picker__swatch ${
                    newColor === swatch
                      ? "customer-tag-picker__swatch--active"
                      : ""
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  },
);

CustomerTagPicker.displayName = "CustomerTagPicker";

export default CustomerTagPicker;
