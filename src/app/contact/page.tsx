"use client";

import { useState } from "react";

export default function ContactPage() {
  const [formData, setFormData] = useState({
    fullName: "",
    workEmail: "",
    companyName: "",
    teamSize: "11-50",
    enquiryType: "Sales & Pricing",
    message: "",
  });
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="bg-background text-on-surface antialiased min-h-screen">
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-16 space-y-8 sm:space-y-12">
        {/* Hero Section */}
        <section className="space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-primary text-xs font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
            <span>Get In Touch</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold text-on-surface tracking-tight leading-tight">
            Let&apos;s Talk About Growing Your Business.
          </h1>
          <p className="text-xs sm:text-base text-on-surface-variant leading-relaxed">
            Have a question, need help choosing a plan or want to explore how Clientol can support your team? We&apos;d love to hear from you.
          </p>
        </section>

        {/* Direct Channels (Bento Grid) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-xl font-bold text-on-surface">Direct Channels</h2>
            <span className="text-[11px] text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-full font-semibold">
              4 routes
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Card 1: Sales */}
            <a
              href="mailto:sales@clientol.io"
              className="group p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/40 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-on-primary transition-colors">
                    <span className="material-symbols-outlined text-lg">payments</span>
                  </div>
                  <span className="material-symbols-outlined text-outline group-hover:text-primary transition-colors text-base">
                    arrow_forward
                  </span>
                </div>
                <h3 className="font-bold text-xs sm:text-sm text-on-surface group-hover:text-primary transition-colors">
                  Sales &amp; Pricing
                </h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-snug">
                  Inquire about custom enterprise volume, platform demos, and tailored team plans.
                </p>
              </div>
              <div className="mt-4 pt-2 border-t border-surface-container flex items-center gap-1.5 text-xs text-primary font-medium">
                <span className="material-symbols-outlined text-sm">mail</span>
                <span>sales@clientol.io</span>
              </div>
            </a>

            {/* Card 2: Partnerships */}
            <a
              href="mailto:partners@clientol.io"
              className="group p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/40 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="w-8 h-8 rounded-lg bg-secondary-container/40 flex items-center justify-center text-secondary group-hover:bg-secondary group-hover:text-on-secondary transition-colors">
                    <span className="material-symbols-outlined text-lg">handshake</span>
                  </div>
                  <span className="material-symbols-outlined text-outline group-hover:text-primary transition-colors text-base">
                    arrow_forward
                  </span>
                </div>
                <h3 className="font-bold text-xs sm:text-sm text-on-surface group-hover:text-primary transition-colors">
                  Partnerships
                </h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-snug">
                  Explore channel partnerships, data licensing, and strategic integrations.
                </p>
              </div>
              <div className="mt-4 pt-2 border-t border-surface-container flex items-center gap-1.5 text-xs text-secondary font-medium">
                <span className="material-symbols-outlined text-sm">mail</span>
                <span>partners@clientol.io</span>
              </div>
            </a>

            {/* Card 3: Technical Support */}
            <a
              href="mailto:support@clientol.io"
              className="group p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/40 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="w-8 h-8 rounded-lg bg-tertiary-fixed flex items-center justify-center text-tertiary group-hover:bg-tertiary group-hover:text-on-tertiary transition-colors">
                    <span className="material-symbols-outlined text-lg">support_agent</span>
                  </div>
                  <span className="material-symbols-outlined text-outline group-hover:text-primary transition-colors text-base">
                    arrow_forward
                  </span>
                </div>
                <h3 className="font-bold text-xs sm:text-sm text-on-surface group-hover:text-primary transition-colors">
                  Technical Support
                </h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-snug">
                  Customer assistance, onboarding guidance, and API technical troubleshooting.
                </p>
              </div>
              <div className="mt-4 pt-2 border-t border-surface-container flex items-center gap-1.5 text-xs text-tertiary font-medium">
                <span className="material-symbols-outlined text-sm">mail</span>
                <span>support@clientol.io</span>
              </div>
            </a>

            {/* Card 4: Enterprise Solutions */}
            <a
              href="mailto:enterprise@clientol.io"
              className="group p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/40 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="w-8 h-8 rounded-lg bg-surface-container-highest flex items-center justify-center text-on-surface group-hover:bg-inverse-surface group-hover:text-inverse-on-surface transition-colors">
                    <span className="material-symbols-outlined text-lg">shield</span>
                  </div>
                  <span className="material-symbols-outlined text-outline group-hover:text-primary transition-colors text-base">
                    arrow_forward
                  </span>
                </div>
                <h3 className="font-bold text-xs sm:text-sm text-on-surface group-hover:text-primary transition-colors">
                  Enterprise Solutions
                </h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-snug">
                  Custom security reviews, SLAs, dedicated infrastructure, and DPA agreements.
                </p>
              </div>
              <div className="mt-4 pt-2 border-t border-surface-container flex items-center gap-1.5 text-xs text-on-surface font-medium">
                <span className="material-symbols-outlined text-sm">mail</span>
                <span>enterprise@clientol.io</span>
              </div>
            </a>
          </div>
        </section>

        {/* SLA Commitment Card */}
        <section className="p-4 rounded-2xl bg-gradient-to-r from-surface-container-low to-surface-container border border-surface-container-highest flex items-start gap-3 shadow-xs">
          <div className="p-2 rounded-xl bg-secondary-container text-on-secondary-container shrink-0 mt-0.5">
            <span className="material-symbols-outlined text-xl" data-weight="fill">
              schedule
            </span>
          </div>
          <div>
            <p className="font-semibold text-xs sm:text-sm text-on-surface">Our Response Promise</p>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Average response time under 2 business hours for sales and priority inquiries.
            </p>
          </div>
        </section>

        {/* Interactive Contact Form (Mobile & Desktop) */}
        <section className="p-5 sm:p-8 rounded-3xl bg-surface-container-lowest border border-outline-variant/50 shadow-sm space-y-4">
          <div>
            <h2 className="text-base sm:text-xl font-bold text-on-surface">Send a Message</h2>
            <p className="text-xs text-on-surface-variant mt-1">
              Fill in the fields below and an account lead will contact you shortly.
            </p>
          </div>

          {submitted ? (
            <div className="p-6 rounded-2xl bg-secondary-container/40 border border-secondary-fixed text-center space-y-2">
              <span className="material-symbols-outlined text-3xl text-secondary">
                check_circle
              </span>
              <h3 className="text-sm sm:text-base font-bold text-on-surface">Message Received!</h3>
              <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
                Thank you, <strong>{formData.fullName}</strong>. A Clientol revenue specialist will follow up at <strong>{formData.workEmail}</strong> within 2 hours.
              </p>
              <button
                onClick={() => {
                  setSubmitted(false);
                  setFormData({
                    fullName: "",
                    workEmail: "",
                    companyName: "",
                    teamSize: "11-50",
                    enquiryType: "Sales & Pricing",
                    message: "",
                  });
                }}
                className="mt-3 px-3 py-1.5 rounded-lg bg-surface-container text-xs font-semibold text-on-surface"
              >
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              {/* Full Name */}
              <div className="space-y-1">
                <label className="block font-medium text-on-surface">
                  Full Name <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                    <span className="material-symbols-outlined text-base">person</span>
                  </span>
                  <input
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors text-on-surface text-xs"
                    placeholder="e.g. Alex Morgan"
                    required
                    type="text"
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  />
                </div>
              </div>

              {/* Work Email */}
              <div className="space-y-1">
                <label className="block font-medium text-on-surface">
                  Work Email <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                    <span className="material-symbols-outlined text-base">mail</span>
                  </span>
                  <input
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors text-on-surface text-xs"
                    placeholder="alex@company.com"
                    required
                    type="email"
                    value={formData.workEmail}
                    onChange={(e) => setFormData({ ...formData, workEmail: e.target.value })}
                  />
                </div>
              </div>

              {/* Company Name */}
              <div className="space-y-1">
                <label className="block font-medium text-on-surface">
                  Company Name <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                    <span className="material-symbols-outlined text-base">corporate_fare</span>
                  </span>
                  <input
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors text-on-surface text-xs"
                    placeholder="Acme Technologies"
                    required
                    type="text"
                    value={formData.companyName}
                    onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                  />
                </div>
              </div>

              {/* Team Size */}
              <div className="space-y-1">
                <label className="block font-medium text-on-surface">Team Size / Company Size</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                    <span className="material-symbols-outlined text-base">groups</span>
                  </span>
                  <select
                    className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors text-on-surface text-xs appearance-none cursor-pointer"
                    value={formData.teamSize}
                    onChange={(e) => setFormData({ ...formData, teamSize: e.target.value })}
                  >
                    <option value="1-10">1-10 employees</option>
                    <option value="11-50">11-50 employees</option>
                    <option value="51-200">51-200 employees</option>
                    <option value="201-1000">201-1000 employees</option>
                    <option value="1000+">1000+ employees</option>
                  </select>
                  <span className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-outline">
                    <span className="material-symbols-outlined text-base">expand_more</span>
                  </span>
                </div>
              </div>

              {/* Enquiry Type */}
              <div className="space-y-1">
                <label className="block font-medium text-on-surface">
                  Enquiry Type <span className="text-error">*</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-outline">
                    <span className="material-symbols-outlined text-base">category</span>
                  </span>
                  <select
                    className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors text-on-surface text-xs appearance-none cursor-pointer"
                    value={formData.enquiryType}
                    onChange={(e) => setFormData({ ...formData, enquiryType: e.target.value })}
                    required
                  >
                    <option value="Sales & Pricing">Sales &amp; Pricing</option>
                    <option value="Request a Demo">Request a Demo</option>
                    <option value="Product Question">Product Question</option>
                    <option value="Partnership">Partnership</option>
                    <option value="Technical Support">Technical Support</option>
                  </select>
                  <span className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-outline">
                    <span className="material-symbols-outlined text-base">expand_more</span>
                  </span>
                </div>
              </div>

              {/* Message */}
              <div className="space-y-1">
                <label className="block font-medium text-on-surface">
                  Message <span className="text-error">*</span>
                </label>
                <textarea
                  className="w-full p-3 rounded-xl border border-outline-variant bg-surface-container-lowest focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors text-on-surface text-xs placeholder:text-outline/70 resize-none"
                  placeholder="Tell us about your prospecting goals, team size, and what you are looking to achieve..."
                  required
                  rows={4}
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                />
              </div>

              {/* Checkbox Consent */}
              <div className="flex items-start gap-2 pt-1">
                <input
                  className="mt-0.5 h-4 w-4 rounded border-outline-variant text-primary focus:ring-primary accent-primary shrink-0"
                  id="privacy-consent"
                  required
                  type="checkbox"
                />
                <label className="text-[11px] text-on-surface-variant leading-snug" htmlFor="privacy-consent">
                  I agree to Clientol&apos;s Privacy Policy and consent to receiving communications regarding this inquiry.
                </label>
              </div>

              {/* Submit Button */}
              <button
                className="w-full py-3 px-4 rounded-xl bg-primary-container text-on-primary font-bold text-xs flex items-center justify-center gap-2 hover:bg-primary active:scale-[0.99] transition-all shadow-sm"
                type="submit"
              >
                <span>Send Message</span>
                <span className="material-symbols-outlined text-base">send</span>
              </button>

              <div className="flex items-center gap-1.5 justify-center text-center pt-1 text-outline text-[11px]">
                <span className="material-symbols-outlined text-sm">lock</span>
                <span>We respect your privacy. No spam. Unsubscribe anytime.</span>
              </div>
            </form>
          )}
        </section>

        {/* Quick FAQ Section */}
        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-xl font-bold text-on-surface">Frequently Asked Questions</h2>
            <span className="material-symbols-outlined text-outline">help_outline</span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/30 space-y-1">
              <p className="font-bold text-on-surface flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0"></span>
                How quickly can our team get started?
              </p>
              <p className="text-on-surface-variant pl-3.5 leading-relaxed">
                Instant self-serve signup with included free credits. You can invite your entire sales reps cohort in under three minutes.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/30 space-y-1">
              <p className="font-bold text-on-surface flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0"></span>
                Do you provide tailored enterprise onboarding?
              </p>
              <p className="text-on-surface-variant pl-3.5 leading-relaxed">
                Yes, dedicated customer success manager for teams of 5+, including workflow automation reviews and CRM sync setup.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/30 space-y-1">
              <p className="font-bold text-on-surface flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0"></span>
                Where are your data centers located?
              </p>
              <p className="text-on-surface-variant pl-3.5 leading-relaxed">
                AWS enterprise multi-region infrastructure with strict encryption at rest and in transit, compliant with SOC2 and GDPR.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
