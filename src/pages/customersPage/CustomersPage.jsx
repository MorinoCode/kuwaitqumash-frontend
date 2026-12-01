import React, { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import Pagination from "../../components/pagination/Pagination";
import { SkeletonCustomersTableRows } from "../../components/skeleton/SkeletonCustomers";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import useBranchStore from "../../store/branchStore";
import {
  useCustomers,
  useCreateCustomer,
  useUpdateCustomer,
  useDeleteCustomer,
  useCustomerTags,
  useCreateCustomerTag,
  useUpdateCustomerTag,
  useDeleteCustomerTag,
} from "../../hooks/useCustomers";
import { normalizeToLatinDigits } from "../../utils/normalizeNumbers.js";
import CustomerTagPicker from "../../components/customers/CustomerTagPicker";
import ManageTagsModal from "../../components/customers/ManageTagsModal";
import ImportContactsModal from "../../components/customers/ImportContactsModal";
import "./CustomersPage.css";
import {
  Users,
  Search,
  Plus,
  Edit,
  Trash2,
  X,
  Loader,
  Tag,
  Upload,
} from "lucide-react";

import { useDebouncedValue } from "../../hooks/useDebouncedValue";

const emptyForm = {
  full_name: "",
  phone: "",
  email: "",
  gender: "M",
  address: "",
  type: "Regular",
  notes: "",
  tag_ids: [],
  pending_tag: null,
};

const CustomerRow = React.memo(({ customer, onRowClick, onEdit, onDelete, t }) => {
  const tags = Array.isArray(customer.tags) ? customer.tags : [];
  const visibleTags = tags.slice(0, 3);
  const extraCount = tags.length - visibleTags.length;

  return (
    <tr onClick={onRowClick} className="customers-table__row">
      <td
        className="customers-table__cell customers-table__cell--name"
        data-label={t("name")}
      >
        {customer.full_name}
      </td>
      <td className="customers-table__cell" data-label={t("phone")}>
        <div>{customer.phone}</div>
        {customer.email ? (
          <small style={{ display: "block", opacity: 0.72, fontSize: "0.78rem" }} dir="ltr">
            {customer.email}
          </small>
        ) : null}
      </td>
      <td className="customers-table__cell" data-label={t("gender")}>
        {customer.gender === "F" ? t("female") : t("male")}
      </td>
      <td className="customers-table__cell" data-label={t("address")}>
        {customer.address || "-"}
      </td>
      <td className="customers-table__cell" data-label={t("type")}>
        <span
          className={`customers-badge customers-badge--${customer.type.toLowerCase()}`}
        >
          {customer.type}
        </span>
      </td>
      <td className="customers-table__cell customers-table__cell--tags" data-label={t("customer_tags", "Tags")}>
        {visibleTags.length > 0 ? (
          <div className="customer-tag-badges">
            {visibleTags.map((tag) => {
              const safeColor = /^#[0-9A-Fa-f]{6}$/.test(tag.color || "")
                ? tag.color
                : "#0ea5e9";
              return (
                <span
                  key={tag.id}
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
              );
            })}
            {extraCount > 0 ? (
              <span className="customer-tag-badge customer-tag-badge--more">
                +{extraCount}
              </span>
            ) : null}
          </div>
        ) : (
          <span className="customers-table__no-tags">-</span>
        )}
      </td>
      <td
        className="customers-table__cell customers-table__cell--actions"
        data-label={t("actions")}
      >
        <div className="customers-table__actions-group">
          <button
            className="customers-action-btn"
            title={t("edit")}
            onClick={onEdit}
          >
            <Edit size={16} />
          </button>
          <button
            className="customers-action-btn customers-action-btn--delete"
            title={t("delete")}
            onClick={onDelete}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </td>
    </tr>
  );
});

CustomerRow.displayName = "CustomerRow";

const CustomersPage = () => {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();

  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 300);
  const [selectedType, setSelectedType] = useState("");
  const [selectedFilterTagIds, setSelectedFilterTagIds] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isManageTagsOpen, setIsManageTagsOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState(null);

  const [formData, setFormData] = useState(emptyForm);

  const { activeBranchId, activeBranchName: branchNameFromStore } =
    useBranchStore();
  const activeBranchName = branchNameFromStore || t("all_branches");

  const [prevBranchId, setPrevBranchId] = useState(activeBranchId);
  if (prevBranchId !== activeBranchId) {
    setPrevBranchId(activeBranchId);
    setCurrentPage(1);
  }

  const branchParam =
    user?.role === "store_owner" && activeBranchId ? activeBranchId : undefined;

  const customerFilters = {
    search: debouncedSearchTerm.trim() || undefined,
    branch_id: branchParam,
    type: selectedType || undefined,
    tag_ids: selectedFilterTagIds.length > 0 ? selectedFilterTagIds : undefined,
    page: currentPage,
    limit: 20,
  };

  const {
    data: customersData,
    isLoading: customersLoading,
    refetch: refetchCustomers,
  } = useCustomers(customerFilters);
  const customers = useMemo(
    () => customersData?.data || [],
    [customersData?.data],
  );
  const loading = customersLoading;
  const pagination = customersData?.pagination || {
    currentPage,
    totalPages: 1,
    totalItems: customers.length,
    itemsPerPage: 20,
    hasNextPage: false,
    hasPrevPage: false,
  };

  const { data: availableTags = [] } = useCustomerTags(branchParam || null);
  const createTagMutation = useCreateCustomerTag();
  const updateTagMutation = useUpdateCustomerTag();
  const deleteTagMutation = useDeleteCustomerTag();

  const createCustomerMutation = useCreateCustomer();
  const updateCustomerMutation = useUpdateCustomer();
  const deleteCustomerMutation = useDeleteCustomer();

  const isSaving =
    createCustomerMutation.isPending || updateCustomerMutation.isPending;

  const selectedFilterTagSet = useMemo(
    () => new Set(selectedFilterTagIds.map((id) => Number(id))),
    [selectedFilterTagIds],
  );

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSearchChange = (e) => {
    setSearchTerm(e.target.value);
    setCurrentPage(1);
  };

  const handleTypeFilterChange = (e) => {
    setSelectedType(e.target.value);
    setCurrentPage(1);
  };

  const toggleFilterTag = (tagId) => {
    const numId = Number(tagId);
    setSelectedFilterTagIds((prev) =>
      prev.includes(numId) ? prev.filter((id) => id !== numId) : [...prev, numId],
    );
    setCurrentPage(1);
  };

  const handleSave = async (e) => {
    e.preventDefault();

    if (!formData.full_name || formData.full_name.trim().length < 2) {
      return toast.error(
        t("name_required") || "Full name must be at least 2 characters",
      );
    }

    const phoneNorm = normalizeToLatinDigits(formData.phone || "").replace(
      /[^0-9+]/g,
      "",
    );
    if (!phoneNorm || phoneNorm.length < 8) {
      return toast.error(
        t("phone_required") || "Valid phone number is required",
      );
    }

    const data = {
      full_name: formData.full_name.trim().substring(0, 255),
      phone: normalizeToLatinDigits(formData.phone || "")
        .trim()
        .substring(0, 50),
      email: formData.email ? formData.email.trim().toLowerCase().substring(0, 255) : "",
      gender: formData.gender || "M",
      type: formData.type || "Regular",
      address: formData.address ? formData.address.trim().substring(0, 500) : "",
      notes: formData.notes ? formData.notes.trim().substring(0, 2000) : "",
      tag_ids: Array.isArray(formData.tag_ids) ? formData.tag_ids : [],
      pending_tag: formData.pending_tag || null,
    };

    if (activeBranchId) data.branch_id = activeBranchId;

    try {
      if (selectedCustomer) {
        await updateCustomerMutation.mutateAsync({
          id: selectedCustomer.id,
          data,
        });
      } else {
        await createCustomerMutation.mutateAsync(data);
      }

      setIsFormOpen(false);
      setFormData(emptyForm);
      setSelectedCustomer(null);
      refetchCustomers();
    } catch (err) {
      toast.error(err.response?.data?.message || t("error_saving_customer"));
    }
  };

  const handleDelete = (id, e) => {
    e.stopPropagation();
    setCustomerToDelete(id);
    setIsConfirmModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!customerToDelete) return;
    try {
      await deleteCustomerMutation.mutateAsync(customerToDelete);
      setIsConfirmModalOpen(false);
      setCustomerToDelete(null);
    } catch {
      setIsConfirmModalOpen(false);
    }
  };

  const openEdit = (customer, e) => {
    e.stopPropagation();
    setSelectedCustomer(customer);
    setFormData({
      full_name: customer.full_name || "",
      phone: customer.phone || "",
      email: customer.email || "",
      gender: customer.gender || "M",
      address: customer.address || "",
      type: customer.type || "Regular",
      notes: customer.notes || "",
      tag_ids: Array.isArray(customer.tags)
        ? customer.tags.map((tag) => Number(tag.id))
        : [],
      pending_tag: null,
    });
    setIsFormOpen(true);
  };

  const renderCustomerFields = () => (
    <>
      <input
        className="customers-form__input"
        placeholder={t("full_name")}
        required
        value={formData.full_name}
        onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
      />

      <div className="customers-form__row">
        <input
          className="customers-form__input"
          placeholder={t("phone")}
          required
          value={formData.phone}
          onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
        />
        <select
          className="customers-form__input"
          value={formData.gender}
          onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
        >
          <option value="M">{t("male")}</option>
          <option value="F">{t("female")}</option>
        </select>
      </div>

      <input
        className="customers-form__input"
        type="email"
        dir="ltr"
        placeholder={t("email_optional") || "Email (optional)"}
        value={formData.email || ""}
        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
      />

      <input
        className="customers-form__input"
        placeholder={t("address")}
        value={formData.address}
        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
      />

      <select
        className="customers-form__input"
        value={formData.type}
        onChange={(e) => setFormData({ ...formData, type: e.target.value })}
      >
        <option value="Regular">{t("regular_customer", "Regular")}</option>
        <option value="VIP">VIP</option>
        <option value="Wholesaler">
          {t("wholesaler_customer", "Wholesaler")}
        </option>
      </select>

      <CustomerTagPicker
        tags={availableTags}
        selectedTagIds={formData.tag_ids || []}
        onChange={(nextTagIds) =>
          setFormData((prev) => ({ ...prev, tag_ids: nextTagIds }))
        }
        onPendingTagChange={(pending) =>
          setFormData((prev) => ({ ...prev, pending_tag: pending }))
        }
        onCreateTag={(tagPayload) => createTagMutation.mutateAsync(tagPayload)}
        isCreating={createTagMutation.isPending}
        theme={theme}
      />

      <textarea
        className="customers-form__input customers-form__input--textarea"
        placeholder={t("notes")}
        rows="2"
        value={formData.notes}
        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
      />
    </>
  );

  return (
    <div
      className={`customers-page customers-page--${theme}`}
      dir={i18n.language === "ar" || i18n.language === "fa" ? "rtl" : "ltr"}
    >
      <header className="customers-page__header">
        <div className="customers-page__titles">
          <h1 className="customers-page__title">
            <Users className="customers-page__title-icon" size={24} />
            {t("customer_management")}
          </h1>
          <p className="customers-page__subtitle">{activeBranchName}</p>
        </div>
        <div className="customers-page__actions">
          <button
            type="button"
            className="customers-page__btn customers-page__btn--secondary"
            onClick={() => setIsImportModalOpen(true)}
          >
            <Upload size={17} /> {t("import_contacts", "Import Contacts")}
          </button>
          <button
            type="button"
            className="customers-page__btn customers-page__btn--secondary"
            onClick={() => setIsManageTagsOpen(true)}
          >
            <Tag size={17} /> {t("manage_tags", "Manage Tags")}
          </button>
          <button
            className="customers-page__btn customers-page__btn--primary"
            onClick={() => {
              setSelectedCustomer(null);
              setFormData(emptyForm);
              setIsFormOpen(true);
            }}
          >
            <Plus size={18} /> {t("new_customer")}
          </button>
        </div>
      </header>

      <div className="customers-page__controls">
        <div className="customers-page__controls-row">
          <div className="customers-search">
            <Search size={18} className="customers-search__icon" />
            <input
              className="customers-search__input"
              placeholder={t("search_customer_placeholder")}
              value={searchTerm}
              onChange={handleSearchChange}
            />
          </div>
          <select
            className="customers-filter-select"
            value={selectedType}
            onChange={handleTypeFilterChange}
            aria-label={t("filter_by_type", "Filter by customer type")}
          >
            <option value="">{t("all_types", "All Types")}</option>
            <option value="Regular">{t("regular_customer", "Regular")}</option>
            <option value="VIP">VIP</option>
            <option value="Wholesaler">
              {t("wholesaler_customer", "Wholesaler")}
            </option>
          </select>
        </div>

        {availableTags.length > 0 ? (
          <div className="customers-tag-filter-bar">
            <span className="customers-tag-filter-bar__label">
              <Tag size={14} /> {t("filter_by_tags", "Filter by tags")}:
            </span>
            <div className="customers-tag-filter-bar__chips">
              {availableTags.map((tag) => {
                const active = selectedFilterTagSet.has(Number(tag.id));
                const safeColor = /^#[0-9A-Fa-f]{6}$/.test(tag.color || "")
                  ? tag.color
                  : "#0ea5e9";
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleFilterTag(tag.id)}
                    className={`customer-tag-chip ${
                      active ? "customer-tag-chip--selected" : ""
                    }`}
                    style={{
                      "--tag-color": safeColor,
                      borderColor: active ? safeColor : `${safeColor}55`,
                      backgroundColor: active
                        ? `${safeColor}29`
                        : `${safeColor}12`,
                    }}
                  >
                    <span
                      className="customer-tag-chip__dot"
                      style={{ backgroundColor: safeColor }}
                    />
                    <span>{tag.name}</span>
                    {tag.customer_count != null ? (
                      <span className="customer-tag-chip__count">
                        {tag.customer_count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
              {selectedFilterTagIds.length > 0 ? (
                <button
                  type="button"
                  className="customers-tag-filter-bar__clear"
                  onClick={() => {
                    setSelectedFilterTagIds([]);
                    setCurrentPage(1);
                  }}
                >
                  <X size={13} /> {t("clear_filters", "Clear")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="customers-table-container">
        <div className="customers-table-wrapper">
          <table className="customers-table">
            <thead className="customers-table__head">
              <tr>
                <th>{t("name")}</th>
                <th>{t("phone")}</th>
                <th>{t("gender")}</th>
                <th>{t("address")}</th>
                <th>{t("type")}</th>
                <th>{t("customer_tags", "Tags")}</th>
                <th>{t("actions")}</th>
              </tr>
            </thead>
            <tbody className="customers-table__body">
              {loading ? (
                <SkeletonCustomersTableRows />
              ) : (
                <>
                  {customers.map((c) => (
                    <CustomerRow
                      key={c.id}
                      customer={c}
                      onRowClick={() => navigate(`/customers/${c.id}`)}
                      onEdit={(e) => openEdit(c, e)}
                      onDelete={(e) => handleDelete(c.id, e)}
                      t={t}
                    />
                  ))}
                  {customers.length === 0 && (
                    <tr>
                      <td colSpan="7" className="customers-table__empty">
                        {t("no_customers_found")}
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {!loading && pagination.totalPages > 1 && (
        <Pagination
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          itemsPerPage={pagination.itemsPerPage}
          onPageChange={handlePageChange}
        />
      )}

      <ManageTagsModal
        isOpen={isManageTagsOpen}
        onClose={() => setIsManageTagsOpen(false)}
        tags={availableTags}
        onCreateTag={(payload) => createTagMutation.mutateAsync(payload)}
        onUpdateTag={(payload) => updateTagMutation.mutateAsync(payload)}
        onDeleteTag={(tagId) => deleteTagMutation.mutateAsync(tagId)}
        isCreating={createTagMutation.isPending}
        isUpdating={updateTagMutation.isPending}
        isDeleting={deleteTagMutation.isPending}
        theme={theme}
      />

      <ImportContactsModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        availableTags={availableTags}
        onCreateTag={(payload) => createTagMutation.mutateAsync(payload)}
        isCreatingTag={createTagMutation.isPending}
        activeBranchId={branchParam || null}
        theme={theme}
        onImported={() => refetchCustomers()}
      />

      {isFormOpen && (
        <div className="customers-modal-overlay">
          <div className={`customers-modal customers-modal--${theme}`}>
            <div className="customers-modal__header">
              <h3 className="customers-modal__title">
                {selectedCustomer ? t("edit_customer") : t("new_customer")}
              </h3>
              <button
                className="customers-modal__close"
                onClick={() => setIsFormOpen(false)}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSave} className="customers-form">
              {renderCustomerFields()}

              <button
                type="submit"
                className="customers-page__btn customers-page__btn--submit"
                disabled={isSaving}
              >
                {isSaving ? (
                  <>
                    <Loader className="customers-spin" size={18} />
                    {t("saving") || "Saving..."}
                  </>
                ) : (
                  t("save_customer")
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {isConfirmModalOpen && (
        <div className="customers-modal-overlay">
          <div className={`customers-modal customers-modal--${theme}`}>
            <div className="customers-modal__header">
              <h3 className="customers-modal__title">
                {t("confirm") || "Confirm"}
              </h3>
              <button
                className="customers-modal__close"
                onClick={() => {
                  setIsConfirmModalOpen(false);
                  setCustomerToDelete(null);
                }}
              >
                <X size={20} />
              </button>
            </div>
            <div className="customers-modal__body">
              <p>{t("confirm_delete_customer")}</p>
              <div
                style={{ display: "flex", gap: "1rem", marginTop: "1.5rem" }}
              >
                <button
                  className="customers-page__btn customers-page__btn--secondary"
                  onClick={() => {
                    setIsConfirmModalOpen(false);
                    setCustomerToDelete(null);
                  }}
                  style={{ flex: 1 }}
                >
                  {t("cancel")}
                </button>
                <button
                  className="customers-page__btn customers-page__btn--danger"
                  onClick={confirmDelete}
                  style={{ flex: 1 }}
                >
                  {t("delete")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomersPage;
