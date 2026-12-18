import React from 'react'
import ProductFaq from '../../product/ProductFaq'
import { HOME_FAQ_EYEBROW, HOME_FAQ_TITLE, HOME_FAQS } from '@site/src/data/landing/home/faq'

export default function HomeFaq() {
  return <ProductFaq idPrefix='home-faq' eyebrow={HOME_FAQ_EYEBROW} title={HOME_FAQ_TITLE} faqs={HOME_FAQS} />
}
