const FIELD_TYPES = new Set(["sign", "stamp", "text", "check", "drop", "image", "hand", "date"]);

export function extractList(response, kind) {
  if (Array.isArray(response)) {
    return response;
  }
  if (!response || typeof response !== "object") {
    return null;
  }
  const keys = kind === "contracts"
    ? ["contractList", "results"]
    : ["templateList", "companyTemplateList", "results"];
  for (const key of keys) {
    if (Array.isArray(response[key])) {
      return response[key];
    }
  }
  return null;
}

function haystack(parts) {
  return parts.filter((part) => part !== undefined && part !== null && part !== "").join(" ").toLowerCase();
}

export function matchesKeyword(item, keyword, kind) {
  if (!keyword) {
    return true;
  }
  const needle = keyword.toLowerCase();
  if (kind === "contracts") {
    const receivers = Array.isArray(item?.receiverList)
      ? item.receiverList
      : Array.isArray(item?.receiver)
        ? item.receiver
        : [];
    const receiverText = receivers
      .map((receiver) => [receiver?.name, receiver?.email, receiver?.user_name, receiver?.user_email].filter(Boolean).join(" "))
      .join(" ");
    return haystack([
      item?.contract_id,
      item?.contractId,
      item?.id,
      item?.title,
      item?.contractName,
      item?.contract_status,
      item?.contract_type,
      receiverText
    ]).includes(needle);
  }
  return haystack([
    item?.id,
    item?.templateId,
    item?.title,
    item?.name,
    item?.description,
    item?.state
  ]).includes(needle);
}

export function matchesStatus(item, status) {
  if (!status) {
    return true;
  }
  const value = String(item?.contract_status || item?.status || item?.state || "").toLowerCase();
  return value === status.toLowerCase();
}

function fieldType(node) {
  const raw = node?.type || node?.coord_type || node?.field_type || node?.fieldType;
  return typeof raw === "string" ? raw.toLowerCase() : "";
}

function walk(node, visit, depth = 0) {
  if (!node || typeof node !== "object" || depth > 30) {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      walk(item, visit, depth + 1);
    }
    return;
  }
  visit(node);
  for (const child of Object.values(node)) {
    walk(child, visit, depth + 1);
  }
}

export function summarizeTemplate(payload) {
  const root = payload && typeof payload === "object" && payload.template && typeof payload.template === "object"
    ? payload.template
    : payload;
  const receivers = [];
  const fields = [];
  const seenReceivers = new Set();
  const seenFields = new Set();

  walk(root, (node) => {
    const type = fieldType(node);
    if (FIELD_TYPES.has(type)) {
      const id = node.id || node.coord_id || `${type}:${fields.length}`;
      const key = `${type}:${id}`;
      if (seenFields.has(key) || fields.length >= 100) {
        return;
      }
      seenFields.add(key);
      fields.push({
        id: node.id ?? node.coord_id ?? null,
        type,
        label: node.label || node.name || node.text || node.tagKey || null,
        required: node.required ?? null
      });
      return;
    }
    const order = node.signOrderNumber ?? node.sign_order_number;
    const role = node.role || node.user_role || node.roleName;
    const name = node.name || node.user_name;
    if (order === undefined && !role) {
      return;
    }
    const key = JSON.stringify([order ?? null, role ?? null, name ?? null, node.email ?? node.user_email ?? null]);
    if (seenReceivers.has(key) || receivers.length >= 50) {
      return;
    }
    seenReceivers.add(key);
    receivers.push({
      signOrderNumber: order ?? null,
      role: role ?? null,
      name: name ?? null,
      email: node.email || node.user_email || null
    });
  });

  return {
    templateId: root?.id || root?.templateId || root?.template_id || null,
    title: root?.title || root?.templateTitle || root?.name || null,
    state: root?.state || root?.status || null,
    receivers,
    fields,
    hasSignOrStampField: fields.some((field) => field.type === "sign" || field.type === "stamp")
  };
}
