import type { TenantConfig } from '../schema';

/**
 * moFlow: the "Grove" direction from the client portal redesign
 * (docs/design/client-portal-redesign-spec.md). Unlike prdf.ts this is not an
 * extraction of a live app: colour, radius, type and density trace to spec
 * §4.1, the wizard chapters to §7.2, and the eligibility questions to Screen 2.
 *
 * Sand ground, forest-green actions, Plus Jakarta Sans. The ground colour and
 * the non-tenant tokens (--ink, --line, …) live in packages/ui-kit/styles/base.css.
 */
export const moflow: TenantConfig = {
  id: 'moflow',
  displayName: 'moFlow',
  // TODO(copy): placeholder strapline until marketing supplies one.
  tagline: 'Funding that moves with your business',
  locale: 'en-ZA',
  currency: 'ZAR',
  // Until design supplies the file, PublicHeader and Sidebar fall back to a
  // text wordmark when this fails to load.
  logoPath: '/moflow-logo.svg',

  // TODO(ops): placeholders in the same shape as kgolo's, until the real
  // production hostnames exist. Locally the tenant is reached through
  // VITE_TENANT_ID=moflow.
  domains: ['moflow-lms.vercel.app', 'moflow-admin.vercel.app'],

  color: {
    brand: {
      50: '#EEF4EF',
      100: '#E3ECE4', // soft brand fills: selected chips, success panels
      200: '#C5D8C9',
      400: '#6E9A7A',
      600: '#2F6B47',
      800: '#1F5135', // PRIMARY: buttons, links, active states, progress
      900: '#163B27', // hover/pressed
    },
    brandOn: '#FFFFFF',
    surface: '#FFFFFF',
    ground: '#F5F1EA',
    status: {
      verified: { fg: '#1F5135', bg: '#E3ECE4', icon: 'check' }, // received / done
      pending: { fg: '#9A3412', bg: '#FCE9DE', icon: 'clock' }, // waiting on applicant
      rejected: { fg: '#B42318', bg: '#FDECEA', icon: 'x-circle' }, // needs a new copy / declined
      missing: { fg: '#5A6157', bg: '#EFEAE0', icon: 'upload' }, // not uploaded yet
    },
  },

  radius: {
    mobile: { control: 12, card: 16, pill: 999 },
    desktop: { control: 10, card: 16, pill: 999 },
  },

  type: {
    sans: "'Plus Jakarta Sans', system-ui, sans-serif",
    headingFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
    weights: { regular: 400, medium: 600 }, // headings use 800 (base.css)
    scale: {
      mobile: { caption: 13, body: 16, subheading: 18, heading: 22, title: 28 },
      desktop: { caption: 13, body: 16, subheading: 20, heading: 26, title: 34 },
    },
    lineHeight: { tight: 1.2, body: 1.5 },
  },

  density: {
    mobile: { gapRow: 16, padControl: '0 14px', padCard: '16px', padSection: '20px 16px' },
    desktop: { gapRow: 20, padControl: '0 14px', padCard: '24px', padSection: '40px 48px' },
  },

  motion: {
    wizardTransition: 'slide',
    durationMs: { fast: 120, base: 220 },
    easing: 'cubic-bezier(.2,.8,.2,1)',
    respectReducedMotion: true,
  },

  copy: {},

  features: {
    impactFields: true,
    eligibilitySelfCheck: true,
    nonFinancialSupport: true, // admin spec §12.6
    inAppNotifications: true,
  },

  wizard: {
    steps: ['businessProfile', 'financials', 'loanDetails', 'documents', 'review'],
    // 'review' is always the final screen, outside the chapters.
    chapters: [
      { id: 'business', label: 'Business', steps: ['businessProfile'] },
      { id: 'money', label: 'Money', steps: ['financials', 'loanDetails'] },
      { id: 'documents', label: 'Documents', steps: ['documents'] },
    ],
    screensPerStep: 1,
    showStepCounter: true,
  },

  // TODO(Q5): moflow's own criteria text. Until the product owner supplies it,
  // the items are PRDF's, in sentence case.
  eligibility: {
    impact: {
      label: 'Developmental impact',
      question: 'Will this funding create jobs or other local impact?',
      help: 'For example hiring, training, or involving a rural community.',
      items: [
        'You can show the developmental impact you expect',
        'You have targets for creating jobs',
        "You're willing to take part in developmental programmes",
        'If you operate in a rural province, a rural community takes part',
        'The project can sustain itself',
        'The business can repay the loan offered',
      ],
    },
    ownership: {
      label: 'Ownership',
      question: 'Is the business more than 50.1% owned by Black women?',
      help: 'And run by South African directors who live in South Africa.',
      items: [
        'The business is more than 50.1% owned by Black women',
        'At least 90% of owners are South African, and South African citizens control operations',
        'All directors work in the business',
        'Applicants are permanent residents of South Africa',
      ],
    },
    compliance: {
      label: 'Registration and compliance',
      question: 'Is the business registered with CIPC and SARS?',
      help: 'You need a valid tax clearance or tax pin, and no director under debt review.',
      items: [
        'The business follows good corporate governance for its legal form',
        'The business is registered with the Companies and Intellectual Property Commission (CIPC)',
        'The business is registered with the South African Revenue Service (SARS) and has a valid tax clearance certificate or tax pin',
        'No member or shareholder is an unrehabilitated insolvent, under debt review, or under an administration order',
      ],
    },
  },
};
