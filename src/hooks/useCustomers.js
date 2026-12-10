import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../api/axios";
import { queryKeys } from "../config/queryClient";
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";

export const useCustomers = (filters = {}) => {
  const queryParams = new URLSearchParams();
  if (filters.search) queryParams.append("search", filters.search);
  if (filters.branch_id) queryParams.append("branch_id", filters.branch_id);
  if (filters.type) queryParams.append("type", filters.type);
  if (Array.isArray(filters.tag_ids) && filters.tag_ids.length > 0) {
    queryParams.append("tag_ids", filters.tag_ids.join(","));
  } else if (filters.tag_id) {
    queryParams.append("tag_id", filters.tag_id);
  }
  if (filters.page) queryParams.append("page", filters.page || 1);
  if (filters.limit) queryParams.append("limit", filters.limit || 20);

  const queryString = queryParams.toString();
  const url = `/customers${queryString ? `?${queryString}` : ""}`;

  return useQuery({
    queryKey: queryKeys.customers(filters),
    queryFn: async () => {
      const res = await api.get(url);
      return res.data;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnMount: true,
  });
};

export const useCustomer = (id) => {
  return useQuery({
    queryKey: queryKeys.customer(id),
    queryFn: async () => {
      const res = await api.get(`/customers/${id}`);
      return res.data.data;
    },
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });
};

export const useCustomerHistory = (id) => {
  return useQuery({
    queryKey: queryKeys.customerHistory(id),
    queryFn: async () => {
      const res = await api.get(`/customers/${id}/history`);
      return res.data.data || [];
    },
    enabled: !!id,
    staleTime: 2 * 60 * 1000,
  });
};

export const useCustomerTags = (branchId = null) => {
  const url = branchId
    ? `/customers/tags?branch_id=${encodeURIComponent(branchId)}`
    : "/customers/tags";

  return useQuery({
    queryKey: queryKeys.customerTags(branchId),
    queryFn: async () => {
      const res = await api.get(url);
      return res.data?.data || [];
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnMount: true,
  });
};

export const useCreateCustomerTag = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post("/customers/tags", data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-tags"] });
      toast.success(t("tag_created_successfully") || "Tag created successfully");
    },
    onError: (error) => {
      toast.error(
        error.response?.data?.message ||
          t("failed_to_create_tag") ||
          "Failed to create tag",
      );
    },
  });
};

export const useUpdateCustomerTag = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async ({ tagId, data }) => {
      const res = await api.put(`/customers/tags/${tagId}`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-tags"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer"] });
      toast.success(t("tag_updated_successfully") || "Tag updated successfully");
    },
    onError: (error) => {
      toast.error(
        error.response?.data?.message ||
          t("failed_to_update_tag") ||
          "Failed to update tag",
      );
    },
  });
};

export const useDeleteCustomerTag = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (tagId) => {
      const res = await api.delete(`/customers/tags/${tagId}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-tags"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer"] });
      toast.success(t("tag_deleted_successfully") || "Tag deleted successfully");
    },
    onError: (error) => {
      toast.error(
        error.response?.data?.message ||
          t("failed_to_delete_tag") ||
          "Failed to delete tag",
      );
    },
  });
};

export const checkCustomerImportDuplicates = async ({ phones, branch_id }) => {
  const payload = { phones };
  if (branch_id) payload.branch_id = branch_id;
  const res = await api.post("/customers/import/check-duplicates", payload);
  return res.data?.data?.duplicates || {};
};

const IMPORT_CHUNK_SIZE = 500;

export const useImportCustomers = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async ({
      contacts = [],
      branch_id = null,
      default_type = "Regular",
      tag_ids = [],
      pending_tag = null,
      tag_existing_duplicates = false,
      onProgress = null,
    }) => {
      const totals = {
        imported_count: 0,
        skipped_duplicates: 0,
        tagged_duplicates: 0,
        invalid_count: 0,
      };

      const newTagsPayload = pending_tag?.name?.trim()
        ? [
            {
              name: pending_tag.name.trim().slice(0, 40),
              color: pending_tag.color || "#0ea5e9",
            },
          ]
        : [];

      const totalChunks = Math.ceil(contacts.length / IMPORT_CHUNK_SIZE);
      for (let i = 0; i < totalChunks; i += 1) {
        const chunk = contacts.slice(
          i * IMPORT_CHUNK_SIZE,
          (i + 1) * IMPORT_CHUNK_SIZE,
        );
        const body = {
          contacts: chunk.map((c) => ({
            full_name: c.full_name,
            phone: c.phone,
            email: c.email || null,
            address: c.address || null,
            notes: c.notes || null,
            gender: c.gender || "M",
            type: c.type || default_type,
          })),
          default_type,
          tag_ids,
          ...(newTagsPayload.length > 0 ? { new_tags: newTagsPayload } : {}),
          tag_existing_duplicates,
          ...(branch_id ? { branch_id } : {}),
        };

        const res = await api.post("/customers/import", body);
        const data = res.data?.data || {};
        totals.imported_count += Number(data.imported_count || 0);
        totals.skipped_duplicates += Number(data.skipped_duplicates || 0);
        totals.tagged_duplicates += Number(data.tagged_duplicates || 0);
        totals.invalid_count += Number(data.invalid_count || 0);

        if (typeof onProgress === "function") {
          onProgress({
            completedChunks: i + 1,
            totalChunks,
          });
        }
      }

      return totals;
    },
    onSuccess: (summary) => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer-tags"] });
      toast.success(
        t("contacts_imported_successfully", {
          count: summary.imported_count,
          defaultValue: `Imported ${summary.imported_count} contacts successfully`,
        }),
      );
    },
    onError: (error) => {
      toast.error(
        error.response?.data?.message ||
          t("failed_to_import_contacts") ||
          "Failed to import contacts",
      );
    },
  });
};

// The customer API only parses JSON: posting multipart left req.body empty and
// the backend rejected every request with "full_name: Required".
const toCustomerPayload = (data) => {
  const payload = {};
  Object.keys(data).forEach((key) => {
    if (key === "front_image" || key === "back_image" || key === "pending_tag") {
      return;
    }
    if (data[key] !== null && data[key] !== undefined) payload[key] = data[key];
  });
  const pendingName = data?.pending_tag?.name?.trim();
  if (pendingName) {
    const existingNewTags = Array.isArray(payload.new_tags)
      ? payload.new_tags
      : [];
    payload.new_tags = [
      ...existingNewTags,
      {
        name: pendingName.slice(0, 40),
        color: data.pending_tag.color || "#0ea5e9",
      },
    ];
  }
  return payload;
};

export const useCreateCustomer = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (data) => {
      const res = await api.post("/customers", toCustomerPayload(data));
      return res.data;
    },
    onSuccess: (data) => {
      const newCustomer = data.data;

      queryClient.setQueriesData({ queryKey: ["customers"] }, (old) => {
        if (!old || !old.data) return old;

        const exists = old.data.some(
          (customer) => customer.id === newCustomer.id,
        );

        return {
          ...old,
          data: exists ? old.data : [newCustomer, ...old.data],
          count: exists ? old.count : (old.count || 0) + 1,
        };
      });

      queryClient.invalidateQueries({
        queryKey: ["customers"],
      });
      queryClient.invalidateQueries({
        queryKey: ["customer-tags"],
      });

      toast.success(
        t("customer_added_successfully") || "Customer added successfully",
      );
    },
    onError: (error) => {
      const errorMessage =
        error.response?.data?.message ||
        t("failed_to_add_customer") ||
        "Failed to add customer";
      toast.error(errorMessage);
    },
  });
};

export const useUpdateCustomer = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.put(`/customers/${id}`, toCustomerPayload(data));
      return res.data;
    },
    onSuccess: (data, variables) => {
      const updatedCustomer = data.data;

      queryClient.setQueryData(
        queryKeys.customer(variables.id),
        (old) => (old?.customer ? { ...old, customer: updatedCustomer } : old),
      );

      queryClient.setQueriesData({ queryKey: ["customers"] }, (old) => {
        if (!old || !old.data) return old;

        return {
          ...old,
          data: old.data.map((customer) =>
            customer.id === variables.id ? updatedCustomer : customer,
          ),
        };
      });

      queryClient.invalidateQueries({
        queryKey: queryKeys.customer(variables.id),
      });
      queryClient.invalidateQueries({
        queryKey: ["customers"],
      });
      queryClient.invalidateQueries({
        queryKey: ["customer-tags"],
      });

      toast.success(
        t("customer_updated_successfully") || "Customer updated successfully",
      );
    },
    onError: (error) => {
      const errorMessage =
        error.response?.data?.message ||
        t("failed_to_update_customer") ||
        "Failed to update customer";
      toast.error(errorMessage);
    },
  });
};

export const useDeleteCustomer = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (id) => {
      const res = await api.delete(`/customers/${id}`);
      return res.data;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["customers"] });
      await queryClient.cancelQueries({ queryKey: queryKeys.customer(id) });

      const previousQueries = queryClient.getQueriesData({
        queryKey: ["customers"],
      });
      const previousCustomer = queryClient.getQueryData(queryKeys.customer(id));

      previousQueries.forEach(([queryKey, oldData]) => {
        if (oldData && oldData.data) {
          queryClient.setQueryData(queryKey, (old) => {
            if (!old || !old.data) return old;

            return {
              ...old,
              data: old.data.filter((customer) => customer.id !== id),
              count: Math.max(0, (old.count || 0) - 1),
            };
          });
        }
      });

      queryClient.removeQueries({ queryKey: queryKeys.customer(id) });

      return { previousQueries, previousCustomer };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["customers"],
      });
      queryClient.invalidateQueries({
        queryKey: ["customer-tags"],
      });

      toast.success(
        t("customer_deleted_successfully") || "Customer deleted successfully",
      );
    },
    onError: (error, id, context) => {
      if (context?.previousQueries) {
        context.previousQueries.forEach(([queryKey, oldData]) => {
          queryClient.setQueryData(queryKey, oldData);
        });
      }
      if (context?.previousCustomer) {
        queryClient.setQueryData(
          queryKeys.customer(id),
          context.previousCustomer,
        );
      }

      const errorMessage =
        error.response?.data?.message ||
        t("failed_to_delete_customer") ||
        "Failed to delete customer";
      toast.error(errorMessage);
    },
  });
};
