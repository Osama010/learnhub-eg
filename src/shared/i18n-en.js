/* قاموس الإنجليزي — مقسّم حسب المنطقة تحت i18n/en/ وبيتجمّع هنا. الرمز # بيمثل رقم متغير. */
import { EN_ADMIN } from "./i18n/en/admin.js";
import { EN_AUTH } from "./i18n/en/auth.js";
import { EN_COMMON } from "./i18n/en/common.js";
import { EN_CORE } from "./i18n/en/core.js";
import { EN_LANDING } from "./i18n/en/landing.js";
import { EN_PUBLIC } from "./i18n/en/public.js";
import { EN_SHARED } from "./i18n/en/shared.js";
import { EN_STUDENT } from "./i18n/en/student.js";
import { EN_TEACHER } from "./i18n/en/teacher.js";

export const EN = Object.assign({},
  EN_ADMIN,
  EN_AUTH,
  EN_COMMON,
  EN_CORE,
  EN_LANDING,
  EN_PUBLIC,
  EN_SHARED,
  EN_STUDENT,
  EN_TEACHER
);
