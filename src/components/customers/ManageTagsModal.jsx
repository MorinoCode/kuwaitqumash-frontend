import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { X, Plus, Edit, Trash2, Check, Loader2, Tag } from "lucide-react";
import { TAG_COLOR_PRESETS } from "./tagColors";

const ManageTagsModal = ({
  isOpen,
  onClose,
  tags = [],
  onCreateTag,
  onUpdateTag,
  onDeleteTag,
  isCreating = false,
  isUpdating = false,
  isDeleting = false,
  theme = "dark",
}) => {
  const { t } = useTranslation();
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(TAG_COLOR_PRESETS[0]);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState(TAG_COLOR_PRESETS[0]);

  if (!isOpen) return null;

  const handleCreate = async (e) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || isCreating) return;
    try {
      await onCreateTag({ name: clean, color: newColor });
      setNewName("");
    } catch {
      // handled by hook toast
    }
  };

  const startEdit = (tag) => {
    setEditingId(tag.id);
    setEditName(tag.name);
    setEditColor(tag.color || TAG_COLOR_PRESETS[0]);
  };

  const handleSaveEdit = async (tagId) => {
    const clean = editName.trim();
    if (!clean || isUpdating) return;
    try {
      await onUpdateTag({ tagId, data: { name: clean, color: editColor } });
      setEditingId(null);
    } catch {
      // handled by hook toast
    }
  };

  const handleDelete = async (tag) => {
    if (isDeleting) return;
    try {
      await onDeleteTag(tag.id);
      if (editingId === tag.id) setEditingId(null);
    } catch {
      // handled by hook toast
    }
  };

  return (
    <div className="customers-modal-overlay">
      <div className={`customers-modal customers-modal--${theme} manage-tags-modal`}>
        <div className="customers-modal__header">
          <h3 className="customers-modal__title">
            <Tag size={18} style={{ marginInlineEnd: "0.45rem", verticalAlign: "middle" }} />
            {t("manage_tags", "Manage Customer Tags")}
          </h3>
          <button
            type="button"
            className="customers-modal__close"
            onClick={onClose}
            aria-label={t("close") || "Close"}
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleCreate} className="manage-tags-modal__create">
          <div className="customer-tag-picker__creator-row">
            <input
              type="text"
              className="customers-form__input"
              placeholder={t("tag_name_placeholder", "e.g. Tailor, Eid, Silk...")}
              value={newName}
              maxLength={40}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button
              type="submit"
              className="customers-page__btn customers-page__btn--primary"
              disabled={!newName.trim() || isCreating}
              style={{ padding: "0.55rem 1rem", whiteSpace: "nowrap" }}
            >
              {isCreating ? (
                <Loader2 size={16} className="customer-tag-picker__spin" />
              ) : (
                <Plus size={16} />
              )}
              {t("add", "Add")}
            </button>
          </div>
          <div className="customer-tag-picker__colors" style={{ marginTop: "0.5rem" }}>
            {TAG_COLOR_PRESETS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Color ${swatch}`}
                aria-pressed={newColor === swatch}
                onClick={() => setNewColor(swatch)}
                className={`customer-tag-picker__swatch ${
                  newColor === swatch ? "customer-tag-picker__swatch--active" : ""
                }`}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </form>

        <div className="manage-tags-modal__list">
          {tags.length === 0 ? (
            <p className="customer-tag-picker__empty" style={{ textAlign: "center", padding: "1.25rem 0" }}>
              {t("no_tags_yet", "No tags yet")}
            </p>
          ) : (
            tags.map((tag) => {
              const isEditing = editingId === tag.id;
              const safeColor = /^#[0-9A-Fa-f]{6}$/.test(tag.color || "")
                ? tag.color
                : "#0ea5e9";
              return (
                <div key={tag.id} className="manage-tags-modal__item">
                  {isEditing ? (
                    <div className="manage-tags-modal__edit-box">
                      <div className="customer-tag-picker__creator-row">
                        <input
                          type="text"
                          className="customer-tag-picker__input"
                          value={editName}
                          maxLength={40}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                        <button
                          type="button"
                          className="customer-tag-picker__save-btn"
                          disabled={!editName.trim() || isUpdating}
                          onClick={() => handleSaveEdit(tag.id)}
                          aria-label={t("save") || "Save"}
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          className="customers-action-btn"
                          onClick={() => setEditingId(null)}
                          aria-label={t("cancel") || "Cancel"}
                        >
                          <X size={14} />
                        </button>
                      </div>
                      <div className="customer-tag-picker__colors">
                        {TAG_COLOR_PRESETS.map((swatch) => (
                          <button
                            key={swatch}
                            type="button"
                            onClick={() => setEditColor(swatch)}
                            className={`customer-tag-picker__swatch ${
                              editColor === swatch
                                ? "customer-tag-picker__swatch--active"
                                : ""
                            }`}
                            style={{ backgroundColor: swatch }}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="manage-tags-modal__info">
                        <span
                          className="customer-tag-badge"
                          style={{
                            borderColor: `${safeColor}66`,
                            backgroundColor: `${safeColor}20`,
                          }}
                        >
                          <span
                            className="customer-tag-badge__dot"
                            style={{ backgroundColor: safeColor }}
                          />
                          {tag.name}
                        </span>
                        <span className="manage-tags-modal__count">
                          {tag.customer_count ?? 0} {t("customers_count_label", "customers")}
                        </span>
                      </div>
                      <div className="customers-table__actions-group">
                        <button
                          type="button"
                          className="customers-action-btn"
                          title={t("edit")}
                          onClick={() => startEdit(tag)}
                        >
                          <Edit size={15} />
                        </button>
                        <button
                          type="button"
                          className="customers-action-btn customers-action-btn--delete"
                          title={t("delete")}
                          disabled={isDeleting}
                          onClick={() => handleDelete(tag)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default ManageTagsModal;
