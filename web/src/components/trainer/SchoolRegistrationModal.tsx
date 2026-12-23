import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatOrgName } from '../../lib/formatters';
import { X, Building2, Save } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const SchoolRegistrationModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { addSchool, currentUser, organizations, language, financialYear } = useApp();

  const [organizationCode, setOrganizationCode] = useState(
    currentUser.organizationCode || (organizations[0]?.code || '')
  );
  const [name, setName] = useState('');
  const [village, setVillage] = useState('Pune');
  const [taluka, setTaluka] = useState('Pune');
  const [district, setDistrict] = useState('Pune');
  const [pinCode, setPinCode] = useState('411030');
  const [programStartDate, setProgramStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [representativeName, setRepresentativeName] = useState('');
  const [representativeContact, setRepresentativeContact] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg(null);
    if (!name.trim() || !representativeName.trim()) {
      setErrorMsg(
        language === 'mr' ? 'कृपया सर्व आवश्यक माहिती भरा.' : 'Please fill all required fields.'
      );
      return;
    }

    setIsSaving(true);
    const res = await addSchool({
      name: name.trim(),
      financialYear: financialYear === 'ALL' ? undefined : financialYear,
      organizationCode,
      village: village.trim() || taluka.trim() || 'Pune',
      taluka: taluka.trim() || village.trim() || 'Pune',
      district: district.trim() || taluka.trim() || 'Pune',
      pinCode: pinCode.trim() || '411030',
      programStartDate,
      representativeName: representativeName.trim(),
      representativeContact: representativeContact.trim(),
      assignedTrainerId: currentUser.authUserId || currentUser.id,
      assignedTrainerName: currentUser.fullName,
    });
    setIsSaving(false);

    if (!res.ok) {
      setErrorMsg(
        res.error ||
          (language === 'mr'
            ? 'शाळा डेटाबेसमध्ये सेव्ह करताना त्रुटी आली.'
            : 'Failed to save school in database.')
      );
      return;
    }

    setName('');
    setRepresentativeName('');
    setRepresentativeContact('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#233d76]/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header with Trust Blue */}
        <div className="bg-[#233d76] px-6 py-4 text-white flex justify-between items-center">
          <div className="flex items-center space-x-2.5">
            <Building2 className="w-5 h-5 text-[#dfaf27]" />
            <h3 className="font-bold text-base">
              {language === 'mr' ? 'शाळा / संस्था नोंदणी' : 'School / Institute Registration'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-300 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body (Matching Page 104 in Old Manual) */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Trainer & Organization Lineage Indicator */}
          <div className="bg-[#233d76]/5 border border-[#233d76]/20 rounded-xl p-3 text-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600">
                {language === 'mr' ? 'नोंदणीकर्ता प्रशिक्षक:' : 'Field Trainer:'}
              </span>
              <span className="font-bold text-[#233d76]">{currentUser.fullName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-600">
                {language === 'mr' ? 'संस्था:' : 'Organization:'}
              </span>
              <span className="font-bold text-slate-800">
                {(() => {
                  const org = organizations.find((o) => o.code === (currentUser.organizationCode || organizationCode));
                  return org ? formatOrgName(org, language) : (currentUser.organizationCode || 'Tarachand Ramnath Seva Trust (Direct)');
                })()}
              </span>
            </div>
          </div>

          {/* Implementing Organization Assignment (dropdown shown if Admin or unassigned) */}
          {!currentUser.organizationCode && organizations.length > 0 && (
            <div>
              <label htmlFor="school-reg-org" className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'अंमलबजावणी संस्था' : 'Implementing Organization'}
              </label>
              <select
                id="school-reg-org"
                name="organizationCode"
                value={organizationCode}
                onChange={(e) => setOrganizationCode(e.target.value)}
                className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-[#233d76] bg-slate-50 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden cursor-pointer"
              >
                <option value="">{language === 'mr' ? '-- संस्था निवडा --' : '-- Select Organization --'}</option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.code}>
                    {language === 'mr' ? org.nameMr : (org.nameEn || org.nameMr)} ({org.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* School Name */}
          <div>
            <label htmlFor="school-reg-name" className="block text-xs font-bold text-slate-700 mb-1">
              {language === 'mr' ? 'शाळा/संस्थेचे नाव *' : 'School Name *'}
            </label>
            <input
              id="school-reg-name"
              name="schoolName"
              type="text"
              required
              placeholder={language === 'mr' ? 'उदा. शाळेचे नाव...' : 'e.g. School / Institution Name...'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden"
              autoFocus
            />
          </div>

          {/* Location fields */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="school-reg-village" className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'गाव / शहर *' : 'Village / City *'}
              </label>
              <input
                id="school-reg-village"
                name="village"
                type="text"
                required
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                className="w-full text-sm px-3.5 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden"
              />
            </div>
            <div>
              <label htmlFor="school-reg-taluka" className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'तालुका *' : 'Taluka *'}
              </label>
              <input
                id="school-reg-taluka"
                name="taluka"
                type="text"
                required
                value={taluka}
                onChange={(e) => setTaluka(e.target.value)}
                className="w-full text-sm px-3.5 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="school-reg-district" className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'जिल्हा *' : 'District *'}
              </label>
              <input
                id="school-reg-district"
                name="district"
                type="text"
                required
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full text-sm px-3.5 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden"
              />
            </div>
            <div>
              <label htmlFor="school-reg-pincode" className="block text-xs font-bold text-slate-700 mb-1">
                {language === 'mr' ? 'पिन कोड *' : 'PIN Code *'}
              </label>
              <input
                id="school-reg-pincode"
                name="pinCode"
                type="text"
                required
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                className="w-full text-sm px-3.5 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden"
              />
            </div>
          </div>

          {/* Program Start Date */}
          <div>
            <label htmlFor="school-reg-start-date" className="block text-xs font-bold text-slate-700 mb-1">
              {language === 'mr' ? 'उपक्रमाची सुरवात दिनांक *' : 'Program Start Date *'}
            </label>
            <input
              id="school-reg-start-date"
              name="programStartDate"
              type="date"
              required
              value={programStartDate}
              onChange={(e) => setProgramStartDate(e.target.value)}
              className="w-full text-sm px-3.5 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden cursor-pointer"
            />
          </div>

          {/* School Representative */}
          <div>
            <label htmlFor="school-reg-rep-name" className="block text-xs font-bold text-slate-700 mb-1">
              {language === 'mr' ? 'शाळा/संस्थेच्या प्रतिनिधीचे नाव *' : 'School Representative Name *'}
            </label>
            <input
              id="school-reg-rep-name"
              name="representativeName"
              type="text"
              required
              placeholder={language === 'mr' ? 'उदा. पाटील मॅडम / जोशी सर' : 'e.g. Patil Madam'}
              value={representativeName}
              onChange={(e) => setRepresentativeName(e.target.value)}
              className="w-full text-sm px-3.5 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden"
            />
          </div>

          {/* Representative Contact */}
          <div>
            <label htmlFor="school-reg-rep-contact" className="block text-xs font-bold text-slate-700 mb-1">
              {language === 'mr' ? 'प्रतिनिधी संपर्क क्रमांक' : 'POC Contact Number'}
            </label>
            <input
              id="school-reg-rep-contact"
              name="representativeContact"
              type="tel"
              placeholder="+91 98220 00000"
              value={representativeContact}
              onChange={(e) => setRepresentativeContact(e.target.value)}
              className="w-full text-sm px-3.5 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[#233d76] focus:outline-hidden"
            />
          </div>

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-xl p-3 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-4 flex items-center justify-end space-x-3 border-t border-slate-100">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              {language === 'mr' ? 'रद्द करा' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center space-x-2 bg-[#233d76] hover:bg-[#1b2f5c] text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4 text-[#dfaf27]" />
              <span>
                {isSaving
                  ? language === 'mr'
                    ? 'सेव्ह होत आहे...'
                    : 'Saving...'
                  : language === 'mr'
                  ? 'सेव्ह करा'
                  : 'Save School'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
