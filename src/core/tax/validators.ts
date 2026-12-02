import { getStateByCode, validateGSTIN } from './indiaStates';
import {
  InvoiceCalculationResult,
  InvoiceMode,
  ValidationIssue,
  ValidationResult,
} from './types';

export interface ProfileForValidation {
  legalName: string;
  addressLine1: string;
  stateCode: string;
  isGstRegistered: boolean;
  gstConfirmedByOwner: boolean;
  gstin?: string;
}

export interface PartyForValidation {
  name: string;
  billingAddress: string;
  stateCode: string;
  gstin?: string;
}

export interface InvoiceValidationSubject {
  mode: InvoiceMode;
  issueDate: string;
  placeOfSupplyStateCode: string;
  shippingAddress?: string;
  shippingStateCode?: string;
  calculation: InvoiceCalculationResult;
  buyer: PartyForValidation;
}

function buildResult(issues: ValidationIssue[]): ValidationResult {
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

function validateCommonFields(
  invoice: InvoiceValidationSubject,
  profile: ProfileForValidation,
  issues: ValidationIssue[]
) {
  if (!profile.legalName.trim()) {
    issues.push({
      field: 'profile.legalName',
      message: 'Supplier legal/trade name is required.',
      severity: 'error',
    });
  }
  if (!profile.addressLine1.trim()) {
    issues.push({
      field: 'profile.addressLine1',
      message: 'Supplier address is required.',
      severity: 'error',
    });
  }
  if (!getStateByCode(profile.stateCode)) {
    issues.push({
      field: 'profile.stateCode',
      message: 'Supplier state & state code must be selected.',
      severity: 'error',
    });
  }
  if (!invoice.buyer.name.trim()) {
    issues.push({
      field: 'buyer.name',
      message: 'Buyer name is required.',
      severity: 'error',
    });
  }
  if (!invoice.issueDate.trim()) {
    issues.push({
      field: 'issueDate',
      message: 'Invoice issue date is required.',
      severity: 'error',
    });
  }
  if (invoice.calculation.lines.length === 0) {
    issues.push({
      field: 'lines',
      message: 'At least one invoice line item is required.',
      severity: 'error',
    });
  }

  invoice.calculation.lines.forEach((line, index) => {
    const row = index + 1;
    if (!line.description.trim()) {
      issues.push({
        field: `lines[${index}].description`,
        message: `Line ${row}: description is required.`,
        severity: 'error',
      });
    }
    if (line.quantity <= 0) {
      issues.push({
        field: `lines[${index}].quantity`,
        message: `Line ${row}: quantity (bags) must be greater than zero.`,
        severity: 'error',
      });
    }
    if (line.bagSizeKg <= 0) {
      issues.push({
        field: `lines[${index}].bagSizeKg`,
        message: `Line ${row}: bag size (in kg) must be greater than zero.`,
        severity: 'error',
      });
    }
    if (line.ratePaise < 0) {
      issues.push({
        field: `lines[${index}].ratePaise`,
        message: `Line ${row}: rate cannot be negative.`,
        severity: 'error',
      });
    }
  });
}

/**
 * Validates CGST Rule 46 essentials for a GST Tax Invoice.
 */
export function validateGSTInvoice(
  invoice: InvoiceValidationSubject,
  profile: ProfileForValidation
): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (invoice.mode !== 'GST_TAX_INVOICE') {
    issues.push({
      field: 'mode',
      message: 'Expected GST_TAX_INVOICE mode.',
      severity: 'error',
    });
  }

  validateCommonFields(invoice, profile, issues);

  if (!profile.isGstRegistered) {
    issues.push({
      field: 'profile.isGstRegistered',
      message: 'GST Tax Invoice requires the business profile to be GST-registered.',
      severity: 'error',
    });
  }

  if (!profile.gstConfirmedByOwner) {
    issues.push({
      field: 'profile.gstConfirmedByOwner',
      message:
        'Owner must confirm GST registration and tax settings in Business Setup before issuing GST invoices.',
      severity: 'error',
    });
  }

  const supplierGstinCheck = validateGSTIN(profile.gstin ?? '');
  if (!supplierGstinCheck.valid) {
    issues.push({
      field: 'profile.gstin',
      message: `Supplier GSTIN invalid: ${supplierGstinCheck.error ?? 'required'}`,
      severity: 'error',
    });
  } else if (
    profile.stateCode &&
    supplierGstinCheck.stateCode &&
    supplierGstinCheck.stateCode !== profile.stateCode.padStart(2, '0')
  ) {
    issues.push({
      field: 'profile.gstin',
      message: `Supplier GSTIN state code (${supplierGstinCheck.stateCode}) does not match selected state (${profile.stateCode}).`,
      severity: 'warning',
    });
  }

  if (!getStateByCode(invoice.placeOfSupplyStateCode)) {
    issues.push({
      field: 'placeOfSupplyStateCode',
      message: 'Place of Supply state is required for GST invoices.',
      severity: 'error',
    });
  }

  if (invoice.buyer.gstin && invoice.buyer.gstin.trim()) {
    const buyerGstinCheck = validateGSTIN(invoice.buyer.gstin);
    if (!buyerGstinCheck.valid) {
      issues.push({
        field: 'buyer.gstin',
        message: `Buyer GSTIN invalid: ${buyerGstinCheck.error}`,
        severity: 'error',
      });
    }
  } else {
    // Rule 46: unregistered recipient >= Rs. 50,000 taxable value requires name, address, delivery state/code
    if (invoice.calculation.taxableValuePaise >= 50000 * 100) {
      if (!invoice.buyer.billingAddress.trim()) {
        issues.push({
          field: 'buyer.billingAddress',
          message:
            'CGST Rule 46: recipient address is required for unregistered supplies of ₹50,000 or more.',
          severity: 'error',
        });
      }
      if (!getStateByCode(invoice.buyer.stateCode)) {
        issues.push({
          field: 'buyer.stateCode',
          message:
            'CGST Rule 46: recipient State & State code are required for unregistered supplies of ₹50,000 or more.',
          severity: 'error',
        });
      }
    }
  }

  invoice.calculation.lines.forEach((line, index) => {
    if (!line.hsnSac.trim()) {
      issues.push({
        field: `lines[${index}].hsnSac`,
        message: `Line ${index + 1}: HSN/SAC is empty; verify HSN/SAC disclosure rules for your turnover slab.`,
        severity: 'warning',
      });
    }
    if (line.cgstPaise + line.sgstPaise > 0 && line.igstPaise > 0) {
      issues.push({
        field: `lines[${index}].tax`,
        message: `Line ${index + 1}: cannot charge both CGST+SGST and IGST.`,
        severity: 'error',
      });
    }
  });

  return buildResult(issues);
}

/**
 * Validates a Non-GST Commercial Invoice and ensures no GST tax is charged.
 */
export function validateNonGSTInvoice(
  invoice: InvoiceValidationSubject,
  profile: ProfileForValidation
): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (invoice.mode !== 'NON_GST_COMMERCIAL') {
    issues.push({
      field: 'mode',
      message: 'Expected NON_GST_COMMERCIAL mode.',
      severity: 'error',
    });
  }

  validateCommonFields(invoice, profile, issues);

  if (
    invoice.calculation.cgstPaise > 0 ||
    invoice.calculation.sgstPaise > 0 ||
    invoice.calculation.igstPaise > 0 ||
    invoice.calculation.totalTaxPaise > 0
  ) {
    issues.push({
      field: 'tax',
      message: 'Non-GST Commercial Invoice must not charge CGST, SGST, or IGST.',
      severity: 'error',
    });
  }

  if (profile.isGstRegistered) {
    issues.push({
      field: 'mode',
      message:
        'Your business profile is marked GST-registered. Ensure a Non-GST Commercial Invoice is legally appropriate for this transaction.',
      severity: 'warning',
    });
  }

  return buildResult(issues);
}
