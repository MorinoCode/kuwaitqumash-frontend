import React, { useState, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import {
  X,
  Upload,
  FileText,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Users,
  Phone,
} from "lucide-react";
import { parseContactsFile } from "../../utils/contactImportParser";
import {
  checkCustomerImportDuplicates,
  useImportCustomers,
} from "../../hooks/useCustomers";
import CustomerTagPicker from "./CustomerTagPicker";
import "./ImportContactsModal.css";

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25MB raw VCF (photos are stripped in-browser)
const MAX_IMPORT_CONTACTS = 5000;

const ImportContactsModal = ({
  isOpen,
  onClose,
  availableTags = [],
  onCreateTag,
  isCreatingTag = false,
  activeBranchId = null,
  theme = "dark",
  onImported = null,
}) => {
  const { t } = useTranslation();
  const fileInputRef = useRef(null);

  const [step, setStep] = useState("upload"); // upload | preview | done
  const [parsing, setParsing] = useState(false);
  const [fileName, setFileName] = useState("");
  const [parsedContacts, setParsedContacts] = useState([]);
  const [invalidCount, setInvalidCount] = useState(0);
  const [intraDupCount, setIntraDupCount] = useState(0);
  const [dbDuplicates, setDbDuplicates] = useState({});
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [searchTerm, setSearchTerm] = useState("");
  const [defaultType, setDefaultType] = useState("Regular");
  const [selectedTagIds, setSelectedTagIds] = useState([]);
  const [pendingTag, setPendingTag] = useState(null);
  const [tagExistingDuplicates, setTagExistingDuplicates] = useState(false);
  const [progress, setProgress] = useState(null);
  const [resultSummary, setResultSummary] = useState(null);

  const importMutation = useImportCustomers();

  const resetModal = () => {
    setStep("upload");
    setParsing(false);
    setFileName("");
    setParsedContacts([]);
    setInvalidCount(0);
    setIntraDupCount(0);
    setDbDuplicates({});
    setSelectedIds(new Set());
    setSearchTerm("");
    setDefaultType("Regular");
    setSelectedTagIds([]);
    setPendingTag(null);
    setTagExistingDuplicates(false);
    setProgress(null);
    setResultSummary(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleClose = () => {
    if (importMutation.isPending) return;
    resetModal();
    onClose();
  };

  const processFile = async (file) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error(
        t("import_file_too_large") || "File is too large (max 25 MB).",
      );
      return;
    }

    setParsing(true);
    setFileName(file.name);
    try {
      const text = await file.text();
      const parsed = parseContactsFile(file.name, text);

      if (parsed.contacts.length === 0) {
        toast.error(
          t("import_no_valid_contacts") ||
            "No valid contacts with phone numbers were found in this file.",
        );
        setParsing(false);
        return;
      }

      const cappedContacts = parsed.contacts.slice(0, MAX_IMPORT_CONTACTS);
      if (parsed.contacts.length > MAX_IMPORT_CONTACTS) {
        toast.info(
          t("import_capped_notice", {
            max: MAX_IMPORT_CONTACTS,
            defaultValue: `Only the first ${MAX_IMPORT_CONTACTS} contacts were loaded.`,
          }),
        );
      }

      let dupMap = {};
      try {
        dupMap = await checkCustomerImportDuplicates({
          phones: cappedContacts.map((c) => c.phone),
          branch_id: activeBranchId || undefined,
        });
      } catch {
        // Non-fatal: backend still deduplicates atomically during import
        dupMap = {};
      }

      const initialSelected = new Set();
      for (const c of cappedContacts) {
        if (!dupMap[c.canonical_phone]) {
          initialSelected.add(c.tempId);
        }
      }

      setParsedContacts(cappedContacts);
      setInvalidCount(parsed.invalidCount);
      setIntraDupCount(parsed.intraFileDuplicateCount);
      setDbDuplicates(dupMap);
      setSelectedIds(initialSelected);
      setStep("preview");
    } catch {
      toast.error(
        t("import_parse_failed") || "Failed to read the selected contact file.",
      );
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file) processFile(file);
  };

  const duplicateContacts = useMemo(
    () => parsedContacts.filter((c) => Boolean(dbDuplicates[c.canonical_phone])),
    [parsedContacts, dbDuplicates],
  );

  const newContacts = useMemo(
    () => parsedContacts.filter((c) => !dbDuplicates[c.canonical_phone]),
    [parsedContacts, dbDuplicates],
  );

  const filteredContacts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return parsedContacts;
    return parsedContacts.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.notes || "").toLowerCase().includes(q),
    );
  }, [parsedContacts, searchTerm]);

  const toggleContact = (tempId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const selectAllNew = () => {
    setSelectedIds(new Set(newContacts.map((c) => c.tempId)));
  };

  const deselectAll = () => {
    setSelectedIds(new Set());
  };

  const hasAnyTag = selectedTagIds.length > 0 || Boolean(pendingTag?.name?.trim());
  const canSubmit =
    !importMutation.isPending &&
    (selectedIds.size > 0 ||
      (tagExistingDuplicates && duplicateContacts.length > 0 && hasAnyTag));

  const handleStartImport = async () => {
    if (!canSubmit) return;

    const chosenNew = parsedContacts.filter((c) => selectedIds.has(c.tempId));
    // Include duplicates in payload ONLY if user explicitly asked to apply tags to them
    const toSend =
      tagExistingDuplicates && hasAnyTag
        ? [
            ...chosenNew,
            ...duplicateContacts.filter((d) => !selectedIds.has(d.tempId)),
          ]
        : chosenNew;

    if (toSend.length === 0) return;

    try {
      const summary = await importMutation.mutateAsync({
        contacts: toSend,
        branch_id: activeBranchId || null,
        default_type: defaultType,
        tag_ids: selectedTagIds,
        pending_tag: pendingTag,
        tag_existing_duplicates: tagExistingDuplicates && hasAnyTag,
        onProgress: setProgress,
      });
      setResultSummary(summary);
      setStep("done");
      if (typeof onImported === "function") onImported(summary);
    } catch {
      // Error toast is already handled by useImportCustomers
    }
  };

  if (!isOpen) return null;

  return (
    <div className="customers-modal-overlay">
      <div
        className={`customers-modal customers-modal--${theme} import-contacts-modal`}
      >
        <div className="customers-modal__header">
          <h3 className="customers-modal__title">
            <Upload
              size={18}
              style={{ marginInlineEnd: "0.45rem", verticalAlign: "middle" }}
            />
            {t("import_contacts", "Import Contacts")}
          </h3>
          <button
            type="button"
            className="customers-modal__close"
            onClick={handleClose}
            aria-label={t("close") || "Close"}
          >
            <X size={20} />
          </button>
        </div>

        {step === "upload" ? (
          <div className="import-contacts__upload-step">
            <div
              className="import-contacts__dropzone"
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".vcf,.vcard,.csv,.txt,text/vcard,text/x-vcard,text/csv"
                className="import-contacts__file-input"
                onChange={handleFileChange}
              />
              {parsing ? (
                <>
                  <Loader2 size={32} className="customer-tag-picker__spin" />
                  <p className="import-contacts__drop-title">
                    {t("import_parsing", "Reading contacts...")}
                  </p>
                </>
              ) : (
                <>
                  <FileText size={32} className="import-contacts__drop-icon" />
                  <p className="import-contacts__drop-title">
                    {t(
                      "import_drop_title",
                      "Click or drag a VCF / CSV contacts file here",
                    )}
                  </p>
                  <p className="import-contacts__drop-sub">
                    {t(
                      "import_supported_formats",
                      "Supports iPhone/iCloud (.vcf), Android/Samsung (.vcf), Google Contacts & Excel (.csv)",
                    )}
                  </p>
                </>
              )}
            </div>

            <div className="import-contacts__guide">
              <p className="import-contacts__guide-title">
                {t("import_how_to_export", "How to export from your phone:")}
              </p>
              <ul>
                <li>
                  <strong>iPhone:</strong>{" "}
                  {t(
                    "import_guide_ios",
                    "Contacts app → Lists → Hold 'All Contacts' → Export → Save as .vcf",
                  )}
                </li>
                <li>
                  <strong>Android:</strong>{" "}
                  {t(
                    "import_guide_android",
                    "Contacts app → Fix & manage → Export to file (.vcf)",
                  )}
                </li>
                <li>
                  <strong>Google / Excel:</strong>{" "}
                  {t(
                    "import_guide_csv",
                    "Export contacts as .csv or .vcf and upload directly here",
                  )}
                </li>
              </ul>
            </div>
          </div>
        ) : null}

        {step === "preview" ? (
          <div className="import-contacts__preview-step">
            <div className="import-contacts__stats">
              <span className="import-contacts__stat">
                <FileText size={14} /> {fileName}
              </span>
              <span className="import-contacts__stat import-contacts__stat--ok">
                {t("import_selected_count", "Selected")}:{" "}
                <strong>{selectedIds.size}</strong> / {newContacts.length}
              </span>
              {duplicateContacts.length > 0 ? (
                <span className="import-contacts__stat import-contacts__stat--warn">
                  {t("import_duplicates_count", "Already in system")}:{" "}
                  <strong>{duplicateContacts.length}</strong>
                </span>
              ) : null}
              {invalidCount + intraDupCount > 0 ? (
                <span className="import-contacts__stat import-contacts__stat--muted">
                  {t("import_skipped_file_count", "No phone / duplicate in file")}
                  : <strong>{invalidCount + intraDupCount}</strong>
                </span>
              ) : null}
            </div>

            <div className="import-contacts__options-grid">
              <div className="import-contacts__option">
                <label className="import-contacts__label">
                  {t("import_default_type", "Customer Type for Imported Contacts")}
                </label>
                <select
                  className="customers-form__input"
                  value={defaultType}
                  onChange={(e) => setDefaultType(e.target.value)}
                >
                  <option value="Regular">
                    {t("regular_customer", "Regular")}
                  </option>
                  <option value="VIP">VIP</option>
                  <option value="Wholesaler">
                    {t("wholesaler_customer", "Wholesaler")}
                  </option>
                </select>
              </div>

              <CustomerTagPicker
                tags={availableTags}
                selectedTagIds={selectedTagIds}
                onChange={setSelectedTagIds}
                onPendingTagChange={setPendingTag}
                onCreateTag={onCreateTag}
                isCreating={isCreatingTag}
                theme={theme}
                label={t("import_assign_tags", "Assign Tags to Imported Contacts")}
              />

              {duplicateContacts.length > 0 ? (
                <label className="import-contacts__checkbox-row">
                  <input
                    type="checkbox"
                    checked={tagExistingDuplicates}
                    onChange={(e) => setTagExistingDuplicates(e.target.checked)}
                  />
                  <span>
                    {t(
                      "import_tag_existing_duplicates",
                      "Also add selected tags to existing duplicate customers",
                    )}
                  </span>
                </label>
              ) : null}
            </div>

            <div className="import-contacts__toolbar">
              <div className="import-contacts__search">
                <Search size={15} />
                <input
                  type="text"
                  placeholder={t(
                    "import_search_preview",
                    "Search contacts to include/exclude...",
                  )}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="import-contacts__select-btns">
                <button
                  type="button"
                  className="import-contacts__mini-btn"
                  onClick={selectAllNew}
                >
                  {t("select_all", "Select All")}
                </button>
                <button
                  type="button"
                  className="import-contacts__mini-btn"
                  onClick={deselectAll}
                >
                  {t("deselect_all", "Deselect All")}
                </button>
              </div>
            </div>

            <div className="import-contacts__list">
              {filteredContacts.map((c) => {
                const isDup = Boolean(dbDuplicates[c.canonical_phone]);
                const checked = selectedIds.has(c.tempId);
                return (
                  <label
                    key={c.tempId}
                    className={`import-contacts__row ${
                      isDup ? "import-contacts__row--dup" : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isDup}
                      onChange={() => toggleContact(c.tempId)}
                    />
                    <div className="import-contacts__row-main">
                      <span className="import-contacts__row-name">
                        {c.full_name}
                      </span>
                      <span className="import-contacts__row-phone">
                        <Phone size={12} /> {c.phone}
                        {c.extra_phones?.length > 0 ? (
                          <span className="import-contacts__extra-badge">
                            +{c.extra_phones.length}{" "}
                            {t("import_extra_in_notes", "in notes")}
                          </span>
                        ) : null}
                      </span>
                    </div>
                    {isDup ? (
                      <span className="import-contacts__dup-badge">
                        <AlertCircle size={12} />{" "}
                        {t("import_duplicate_badge", "Already exists")}
                      </span>
                    ) : null}
                  </label>
                );
              })}
            </div>

            <div className="import-contacts__footer">
              <button
                type="button"
                className="customers-page__btn customers-page__btn--secondary"
                onClick={resetModal}
                disabled={importMutation.isPending}
              >
                {t("back", "Back")}
              </button>
              <button
                type="button"
                className="customers-page__btn customers-page__btn--primary"
                disabled={!canSubmit}
                onClick={handleStartImport}
              >
                {importMutation.isPending ? (
                  <>
                    <Loader2 size={16} className="customer-tag-picker__spin" />
                    {progress
                      ? `${progress.completedChunks}/${progress.totalChunks}`
                      : t("importing", "Importing...")}
                  </>
                ) : (
                  <>
                    <Users size={16} />
                    {t("import_confirm_btn", "Import Contacts")} (
                    {selectedIds.size})
                  </>
                )}
              </button>
            </div>
          </div>
        ) : null}

        {step === "done" && resultSummary ? (
          <div className="import-contacts__done-step">
            <CheckCircle2 size={44} className="import-contacts__done-icon" />
            <h4>{t("import_complete_title", "Import Complete")}</h4>
            <div className="import-contacts__done-grid">
              <div className="import-contacts__done-card">
                <span>{t("import_result_added", "New Customers Added")}</span>
                <strong>{resultSummary.imported_count}</strong>
              </div>
              <div className="import-contacts__done-card">
                <span>{t("import_result_duplicates", "Duplicates Skipped")}</span>
                <strong>{resultSummary.skipped_duplicates}</strong>
              </div>
              {resultSummary.tagged_duplicates > 0 ? (
                <div className="import-contacts__done-card">
                  <span>
                    {t("import_result_tagged_dups", "Existing Tagged")}
                  </span>
                  <strong>{resultSummary.tagged_duplicates}</strong>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="customers-page__btn customers-page__btn--primary"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={handleClose}
            >
              {t("done", "Done")}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default ImportContactsModal;
