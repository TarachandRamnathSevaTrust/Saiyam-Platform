import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { ShieldCheck, LogOut, Calendar, Menu, X, Check, ChevronDown, Lock, LayoutDashboard, Building2 } from 'lucide-react';
import { formatOrgName } from '../../lib/formatters';

interface HeaderProps {
  activeTab?: string;
  onNavigateTab?: (tab: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ activeTab, onNavigateTab }) => {
  const {
    currentUser,
    logout,
    organizations,
    language,
    setLanguage,
    financialYear,
    setFinancialYear,
    availableFinancialYears,
  } = useApp();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [openFyMenu, setOpenFyMenu] = useState<'DESKTOP' | 'MOBILE' | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  const [rootFontPx, setRootFontPx] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('saiyam_root_font_px'));
      if (Number.isFinite(saved) && saved >= 14 && saved <= 20) return saved;
    } catch {
      // ignore storage errors
    }
    return 16;
  });

  useEffect(() => {
    document.documentElement.style.fontSize = `${rootFontPx}px`;
    try {
      localStorage.setItem('saiyam_root_font_px', String(rootFontPx));
    } catch {
      // ignore storage errors
    }
  }, [rootFontPx]);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isMobileMenuOpen]);

  useEffect(() => {
    if (!openFyMenu) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-fy-menu]')) {
        setOpenFyMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openFyMenu]);

  const fyDisplayLabel =
    financialYear === 'ALL'
      ? language === 'mr'
        ? 'सर्व वर्षे'
        : 'All Years'
      : `FY ${financialYear}`;

  const isTrustAdmin = currentUser.role === 'TRUST_ADMIN';
  const isOrgCoordinator = currentUser.role === 'ORG_COORDINATOR';
  const isFieldTrainerRole =
    currentUser.role === 'FIELD_TRAINER' || currentUser.role === 'HEAD_TRAINER';
  const currentOrg = organizations.find((o) => o.code === currentUser.organizationCode);

  const roleLabel =
    currentUser.role === 'TRUST_ADMIN'
      ? language === 'mr'
        ? 'विश्वस्त (Admin)'
        : 'Trust Executive'
      : currentUser.role === 'ORG_COORDINATOR'
      ? language === 'mr'
        ? 'संस्था समन्वयक'
        : 'NGO Coordinator'
      : currentUser.role === 'FIELD_TRAINER'
      ? language === 'mr'
        ? 'क्षेत्र प्रशिक्षक'
        : 'Field Trainer'
      : language === 'mr'
      ? 'भूमिका वाटप बाकी'
      : 'Role Pending';

  return (
    <header className="bg-[#233d76] text-white shadow-md pt-[env(safe-area-inset-top,0px)]">
      {/* Primary Top Bar */}
      <div className="w-full max-w-[1650px] mx-auto px-3 sm:px-8 lg:px-10">
        <div className="flex justify-between items-center h-14 sm:h-16">
          {/* Logo & Platform Name */}
          <div className="flex items-center space-x-2 sm:space-x-3.5">
            <div className="bg-white rounded-xl p-1 sm:p-1.5 flex items-center justify-center shadow-xs shrink-0 border border-white/20">
              <img
                src="/saiyam-logo.png"
                alt="संयम (SAIYAM)"
                className="h-8 sm:h-11 w-auto object-contain"
              />
            </div>
            <div className="leading-tight">
              <div className="flex items-center space-x-1.5 sm:space-x-2">
                <span className="font-bold text-base sm:text-xl tracking-tight text-white trust-heading">
                  {language === 'mr' ? 'संयम' : 'SAIYAM'}
                </span>
                <span className="text-[9px] sm:text-[11px] bg-[#dfaf27] text-[#233d76] font-black px-1.5 sm:px-2 py-0.5 rounded-sm shadow-2xs">
                  TRUST
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-[#f0da9a] font-medium hidden sm:block mt-0.5">
                {language === 'mr'
                  ? 'ताराचंद रामनाथ सेवा ट्रस्ट, पुणे'
                  : 'Tarachand Ramnath Seva Trust, Pune'}
              </p>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center space-x-1.5 sm:space-x-2.5">
            {/* Accessibility Font Size Controls (A- / A / A+) */}
            <div
              className="flex items-center rounded-lg border border-[#3b5998] bg-[#1a2d57] p-0.5 shadow-2xs"
              role="group"
              aria-label={language === 'mr' ? 'फॉन्ट आकार नियंत्रित करा' : 'Adjust font size'}
            >
              <button
                type="button"
                disabled={rootFontPx <= 14}
                onClick={() => setRootFontPx((prev) => Math.max(14, prev - 1))}
                className="px-2 py-1 rounded-md text-[11px] font-bold text-[#f0da9a] hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-all"
                title={language === 'mr' ? 'फॉन्ट लहान करा (A-)' : 'Decrease font size (A-)'}
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setRootFontPx(16)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  rootFontPx === 16
                    ? 'bg-[#dfaf27] text-[#233d76] font-black shadow-xs'
                    : 'text-[#f0da9a] hover:text-white hover:bg-white/10'
                }`}
                title={language === 'mr' ? 'सामान्य फॉन्ट आकार (A)' : 'Reset font size (A)'}
              >
                A
              </button>
              <button
                type="button"
                disabled={rootFontPx >= 20}
                onClick={() => setRootFontPx((prev) => Math.min(20, prev + 1))}
                className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  rootFontPx > 16
                    ? 'bg-[#dfaf27] text-[#233d76] font-black shadow-xs'
                    : 'text-[#f0da9a] hover:text-white hover:bg-white/10'
                }`}
                title={language === 'mr' ? 'फॉन्ट मोठा करा (A+)' : 'Increase font size (A+)'}
              >
                A+
              </button>
            </div>

            {/* Language Switcher: Explicit Two-Pill Segmented Control (Zero Ambiguity) */}
            <div className="flex items-center rounded-lg border border-[#3b5998] bg-[#1a2d57] p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  language === 'en'
                    ? 'bg-[#dfaf27] text-[#233d76] font-black shadow-xs'
                    : 'text-[#f0da9a] hover:text-white hover:bg-white/10'
                }`}
                title="Switch to English"
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage('mr')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                  language === 'mr'
                    ? 'bg-[#dfaf27] text-[#233d76] font-black shadow-xs'
                    : 'text-[#f0da9a] hover:text-white hover:bg-white/10'
                }`}
                title="मराठी भाषेवर जा"
              >
                मराठी
              </button>
            </div>

            {/* Financial Year Selector (Locked badge for Field Trainers; dropdown for Admin/Coordinator) */}
            {isFieldTrainerRole ? (
              <div
                className="hidden sm:flex items-center space-x-2 text-sm font-bold px-3.5 py-1.5 rounded-lg border border-[#dfaf27]/60 bg-[#1a2d57] text-[#f0da9a] shadow-2xs select-none"
                title={language === 'mr' ? 'नेमलेले आर्थिक वर्ष (लॉक केलेले)' : 'Assigned Financial Year (Locked)'}
              >
                <Calendar className="w-4 h-4 text-[#dfaf27] shrink-0" />
                <span>FY {financialYear}</span>
                <Lock className="w-3.5 h-3.5 text-[#dfaf27]/80 shrink-0" />
              </div>
            ) : (
              <div className="relative hidden sm:block" data-fy-menu="desktop">
              <button
                id="header-fy-select"
                type="button"
                aria-label={language === 'mr' ? 'आर्थिक वर्ष निवडा' : 'Select Financial Year'}
                aria-expanded={openFyMenu === 'DESKTOP'}
                onClick={() => setOpenFyMenu((prev) => (prev === 'DESKTOP' ? null : 'DESKTOP'))}
                className="flex items-center space-x-2 text-sm font-bold px-3.5 py-1.5 rounded-lg border border-[#dfaf27]/60 bg-[#1a2d57] hover:bg-[#203a73] text-[#f0da9a] shadow-2xs cursor-pointer transition-colors"
                title={language === 'mr' ? 'आर्थिक वर्ष निवडा' : 'Select Financial Year'}
              >
                <Calendar className="w-4 h-4 text-[#dfaf27] shrink-0" />
                <span>{fyDisplayLabel}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#dfaf27] transition-transform ${
                    openFyMenu === 'DESKTOP' ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openFyMenu === 'DESKTOP' && (
                <div className="absolute right-0 mt-1.5 w-44 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 z-50 py-1 overflow-hidden">
                  {availableFinancialYears.map((fy) => {
                    const isSelected = financialYear === fy;
                    return (
                      <button
                        key={fy}
                        type="button"
                        onClick={() => {
                          setFinancialYear(fy);
                          setOpenFyMenu(null);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                            : 'text-slate-700 hover:bg-slate-50 font-semibold'
                        }`}
                      >
                        <span>FY {fy}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#233d76]" />}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setFinancialYear('ALL');
                      setOpenFyMenu(null);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      financialYear === 'ALL'
                        ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                        : 'text-slate-700 hover:bg-slate-50 font-semibold'
                    }`}
                  >
                    <span>{language === 'mr' ? 'सर्व वर्षे (All)' : 'All Years'}</span>
                    {financialYear === 'ALL' && <Check className="w-3.5 h-3.5 text-[#233d76]" />}
                  </button>
                </div>
              )}
            </div>
            )}

            {/* 3-Line Square Menu Button (PC & Mobile: User Info, Designation, Org, DPDP Act & Logout) */}
            <div ref={mobileMenuRef} className="relative">
              <button
                type="button"
                aria-label={language === 'mr' ? 'मेनू उघडा' : 'Open menu'}
                aria-expanded={isMobileMenuOpen}
                onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                className="w-9 h-9 rounded-lg border border-[#dfaf27]/60 bg-[#1a2d57] hover:bg-[#203a73] text-[#f0da9a] flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
              >
                {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>

              {isMobileMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white text-slate-800 rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
                  {/* User Name, Designation & Assigned Org */}
                  <div className="bg-[#1a2d57] text-white px-4 py-3.5 border-b border-[#345396] space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                      <span className="text-sm font-bold truncate">{currentUser.fullName}</span>
                    </div>
                    <p className="text-xs text-[#f0da9a] font-semibold leading-snug">
                      {roleLabel}
                    </p>
                    {currentOrg && (
                      <p className="text-[11px] text-slate-200 leading-snug">
                        {formatOrgName(currentOrg, language)}
                      </p>
                    )}
                  </div>

                  {/* DPDP Act (2023) Protected Line */}
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center space-x-2 text-xs font-semibold text-[#233d76]">
                    <ShieldCheck className="w-4 h-4 text-[#dfaf27] shrink-0" />
                    <span>DPDP Act (2023) Protected</span>
                  </div>

                  {/* Trust Admin Operations Navigation (Moved out of main Trustee dashboard) */}
                  {currentUser.role === 'TRUST_ADMIN' && onNavigateTab && (
                    <div className="p-2.5 border-b border-slate-100 space-y-1">
                      <span className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                        {language === 'mr' ? 'प्रशासन व कामकाज' : 'Admin & Operations'}
                      </span>
                      {(
                        [
                          {
                            id: 'DASHBOARD',
                            label: language === 'mr' ? 'विश्वस्त डॅशबोर्ड' : 'Trust Dashboard',
                            icon: LayoutDashboard,
                          },
                          {
                            id: 'GOVERNANCE',
                            label: language === 'mr' ? 'प्रशासन (संस्था व प्रशिक्षक)' : 'Governance (Orgs & Trainers)',
                            icon: ShieldCheck,
                          },
                          {
                            id: 'SCHOOLS',
                            label: language === 'mr' ? 'शाळा व गठ्ठा पडताळणी' : 'Schools & Bundle Audit',
                            icon: Building2,
                          },
                        ] as const
                      ).map((item) => {
                        const Icon = item.icon;
                        const isActive = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onNavigateTab(item.id);
                              setIsMobileMenuOpen(false);
                            }}
                            className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-[#233d76] text-white'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#dfaf27]' : 'text-[#233d76]'}`} />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Financial Year Selector (Mobile: Locked for FT, Selectable for Admin/Coordinator) */}
                  <div className="sm:hidden p-3 border-b border-slate-100 space-y-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#233d76]" />
                      <span>{language === 'mr' ? 'आर्थिक वर्ष' : 'Financial Year'}</span>
                    </span>
                    {isFieldTrainerRole ? (
                      <div className="flex items-center justify-between px-3 py-2 rounded-lg text-sm bg-[#233d76]/10 text-[#233d76] font-extrabold border border-[#233d76]/20">
                        <span>FY {financialYear}</span>
                        <span className="inline-flex items-center space-x-1 text-[11px] font-bold text-slate-600">
                          <Lock className="w-3 h-3 text-[#dfaf27]" />
                          <span>{language === 'mr' ? 'नियुक्त' : 'Assigned'}</span>
                        </span>
                      </div>
                    ) : (
                    <div className="space-y-1.5">
                      {availableFinancialYears.map((fy) => {
                        const isSelected = financialYear === fy;
                        return (
                          <button
                            key={fy}
                            type="button"
                            onClick={() => {
                              setFinancialYear(fy);
                              setIsMobileMenuOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 rounded-lg text-sm flex items-center justify-between cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-[#233d76] text-white font-bold'
                                : 'bg-slate-50 text-slate-700 hover:bg-slate-100 font-semibold'
                            }`}
                          >
                            <span>FY {fy}</span>
                            {isSelected && <Check className="w-4 h-4 text-[#dfaf27]" />}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setFinancialYear('ALL');
                          setIsMobileMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-sm flex items-center justify-between cursor-pointer transition-colors ${
                          financialYear === 'ALL'
                            ? 'bg-[#233d76] text-white font-bold'
                            : 'bg-slate-50 text-slate-700 hover:bg-slate-100 font-semibold'
                        }`}
                      >
                        <span>{language === 'mr' ? 'सर्व वर्षे (All)' : 'All Years'}</span>
                        {financialYear === 'ALL' && <Check className="w-4 h-4 text-[#dfaf27]" />}
                      </button>
                    </div>
                    )}
                  </div>

                  {/* Logout Action */}
                  <div className="p-3">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        logout();
                      }}
                      className="w-full flex items-center justify-center space-x-2 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition-colors shadow-xs cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{language === 'mr' ? 'लॉगआउट' : 'Logout'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sub-Header: Role Context + Financial Year Selector for all logged-in roles */}
      <div className="sm:hidden bg-[#1a2d57] border-t border-[#345396] px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
        {/* Role Pill */}
        <div className="flex items-center space-x-1.5 truncate min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
          <span className="text-[11px] font-bold text-[#f0da9a] truncate">
            {isTrustAdmin
              ? language === 'mr' ? '👑 विश्वस्त' : '👑 Trust Admin'
              : isOrgCoordinator
              ? language === 'mr' ? `🏢 समन्वयक: ${currentUser.fullName}` : `🏢 Lead: ${currentUser.fullName}`
              : currentUser.role === 'FIELD_TRAINER'
              ? `👤 ${currentUser.fullName}`
              : (language === 'mr' ? '⏳ भूमिका बाकी' : '⏳ Role Pending')}
          </span>
          {currentOrg && (
            <span className="text-[10px] text-slate-300 truncate font-normal">
              [{formatOrgName(currentOrg, language)}]
            </span>
          )}
        </div>

        {/* Financial Year Selector (Mobile: Locked for FT, Dropdown for Admin/Coordinator) */}
        {isFieldTrainerRole ? (
          <div
            className="shrink-0 flex items-center space-x-1.5 text-xs font-black rounded-lg border border-[#dfaf27]/70 bg-[#233d76] text-[#dfaf27] px-3 py-1 select-none"
            title={language === 'mr' ? 'नेमलेले आर्थिक वर्ष' : 'Assigned Financial Year'}
          >
            <Calendar className="w-3.5 h-3.5 text-[#dfaf27] shrink-0" />
            <span>FY {financialYear}</span>
            <Lock className="w-3 h-3 text-[#dfaf27]/80 shrink-0" />
          </div>
        ) : (
        <div className="relative shrink-0" data-fy-menu="mobile">
          <button
            id="header-fy-select-mobile"
            type="button"
            aria-label={language === 'mr' ? 'आर्थिक वर्ष निवडा' : 'Select Financial Year'}
            aria-expanded={openFyMenu === 'MOBILE'}
            onClick={() => setOpenFyMenu((prev) => (prev === 'MOBILE' ? null : 'MOBILE'))}
            className="flex items-center space-x-1.5 text-xs font-black rounded-lg border border-[#dfaf27]/70 bg-[#233d76] text-[#dfaf27] px-3 py-1 cursor-pointer"
            title={language === 'mr' ? 'आर्थिक वर्ष निवडा' : 'Select Financial Year'}
          >
            <Calendar className="w-3.5 h-3.5 text-[#dfaf27] shrink-0" />
            <span>{fyDisplayLabel}</span>
            <ChevronDown
              className={`w-3 h-3 text-[#dfaf27] transition-transform ${
                openFyMenu === 'MOBILE' ? 'rotate-180' : ''
              }`}
            />
          </button>
          {openFyMenu === 'MOBILE' && (
            <div className="absolute right-0 mt-1.5 w-44 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 z-50 py-1 overflow-hidden">
              {availableFinancialYears.map((fy) => {
                const isSelected = financialYear === fy;
                return (
                  <button
                    key={fy}
                    type="button"
                    onClick={() => {
                      setFinancialYear(fy);
                      setOpenFyMenu(null);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                        : 'text-slate-700 hover:bg-slate-50 font-semibold'
                    }`}
                  >
                    <span>FY {fy}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#233d76]" />}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setFinancialYear('ALL');
                  setOpenFyMenu(null);
                }}
                className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between cursor-pointer transition-colors ${
                  financialYear === 'ALL'
                    ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                    : 'text-slate-700 hover:bg-slate-50 font-semibold'
                }`}
              >
                <span>{language === 'mr' ? 'सर्व वर्षे (All)' : 'All Years'}</span>
                {financialYear === 'ALL' && <Check className="w-3.5 h-3.5 text-[#233d76]" />}
              </button>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Coordinator Sub-Bar for NGO Coordinator */}
      {isOrgCoordinator && (
        <div className="bg-[#142345] border-t border-[#294279] px-3 sm:px-8 lg:px-12 py-1 sm:py-1.5 flex items-center justify-between text-xs text-[#f0da9a]">
          <div className="flex items-center space-x-2 truncate">
            <span className="text-[9px] sm:text-[10px] font-black bg-[#dfaf27] text-[#233d76] px-1.5 py-0.5 rounded-sm shrink-0">
              {language === 'mr' ? 'संस्था नियंत्रण कक्ष' : 'Partner Portal'}
            </span>
            <span className="text-white text-xs font-bold truncate">
              {currentUser.fullName} {currentOrg ? `• ${formatOrgName(currentOrg, language)}` : ''}
            </span>
          </div>
          <span className="text-[11px] text-slate-300 hidden sm:inline">
            {language === 'mr' ? 'प्रशिक्षक व शाळा प्रगती नियंत्रण' : 'FTs & School Progress Desk'}
          </span>
        </div>
      )}

      {/* Sub-Bar for Field Trainer (Desktop only) */}
      {!isTrustAdmin && !isOrgCoordinator && (
        <div className="hidden sm:flex bg-[#142345] border-t border-[#294279] px-3 sm:px-8 lg:px-12 py-1 sm:py-1.5 flex-row items-center justify-between gap-1 text-xs text-[#f0da9a]">
          <div className="flex items-center space-x-2">
            <span className="text-[9px] sm:text-[10px] font-black bg-[#dfaf27] text-[#233d76] px-1.5 py-0.5 rounded-sm shrink-0">
              {language === 'mr' ? 'क्षेत्र कार्य' : 'Field Work'}
            </span>
            <span className="text-white text-xs font-bold truncate">
              {currentUser.fullName}
            </span>
          </div>

          <span className="text-slate-300 text-xs">
            {language === 'mr'
              ? 'किशोरवयीन व्यसनमुक्ती व मूल्यशिक्षण प्रकल्प'
              : 'Adolescent Anti-Addiction & Value Education Initiative'}
          </span>
        </div>
      )}
    </header>
  );
};
