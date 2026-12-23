// مسميات الشاشات حسب نوع النشاط — كل نص بيتغيّر مع النوع بيتقرأ من هنا
import { state } from './store.js';

export const LABELS = {
  restaurant: {
    business: 'مطعم / كافيه',
    businessShort: 'مطعم',
    items: 'الأطباق',
    menu: 'المنيو والأصناف',
    productsTab: 'المنيو',
    newItem: 'طبق جديد',
    addItem: 'إضافة طبق',
    editItem: 'تعديل طبق',
    searchSale: 'ابحث عن طبق أو مشروب',
    searchProducts: 'ابحث في المنيو',
    costLabel: 'تكلفة الطبق',
    unitDefault: 'طبق',
    namePlaceholder: 'مثال: كشري وسط',
    editorSub: 'المطعم: سعر الطبق والتكلفة',
    orderType: 'نوع الطلب',
    dine: 'صالة',
    delivery: 'دليفري',
    splitLabel: 'مبيعات صالة / دليفري',
    hasService: true,
    typeNote: 'المطعم: منيو وأطباق وطاولة وصالة/دليفري، وكل حاجة تتطبع على الإيصال.',
  },
  clothes: {
    business: 'محل ملابس',
    businessShort: 'محل ملابس',
    items: 'القطع',
    menu: 'المنتجات',
    productsTab: 'المنتجات',
    newItem: 'منتج جديد',
    addItem: 'إضافة منتج',
    editItem: 'تعديل منتج',
    searchSale: 'ابحث بالاسم أو امسح الباركود',
    searchProducts: 'ابحث في المنتجات',
    costLabel: 'تكلفة القطعة',
    unitDefault: 'قطعة',
    namePlaceholder: 'مثال: تيشيرت قطن',
    editorSub: 'الملابس: مقاسات وألوان وباركود',
    orderType: '',
    dine: '',
    delivery: 'شحن',
    splitLabel: '',
    hasService: false,
    typeNote: 'محل ملابس: منتجات وقطع ومقاسات وباركود، ومبيعات كاش وآجل وشحن للأوردرات.',
  },
};

export function typeKey() { return state().shop.preset === 'clothes' ? 'clothes' : 'restaurant'; }
export function L() { return LABELS[typeKey()]; }
