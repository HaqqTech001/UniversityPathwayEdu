# University Pathway Website Image Audit

Status: modern photography references implemented on the reviewed public/student pages; CMS gallery now displays approved uploaded media only. Existing local leadership, facility, logo and examination identity assets remain protected. Final browser/device visual QA is still required.
Branch reviewed: ui/student-chat-redesign

## Visual identity for photography

Use the existing brand palette as wardrobe and art-direction guidance:
- Navy #111A43 — primary wardrobe colour for professional portraits, lecturers and student groups.
- Crimson #C62839 — controlled accent in selected shirts, blouses, ties, scarves or small garment details.
- Soft white #F7F8FC — clean shirts, blouses and bright academic styling.
- Gold #D5A75B — restrained accent only; avoid making it a dominant clothing colour.

Do not dress every person identically. Use a believable mix of navy, white and neutral garments, with occasional crimson or gold accents. Preserve natural skin tones, realistic lighting, culturally appropriate clothing, and authentic Nigerian learning environments. Avoid fake uniforms, exaggerated logos, text baked into photographs, watermarks, artificial-looking faces, and overly posed stock-photo scenes.

## Existing local image assets

Assets currently found under apps/web/public/images/:
- about_hero.jpg, admissions_hero.jpg, african_students_hero.jpg, auth_student.jpg
- avatar_amina.jpg, avatar_fatima.jpg, avatar_tunde.jpg
- blog_alevel.jpg, blog_counselling.jpg, blog_hero.jpg, blog_intl.jpg, blog_jamb.jpg, blog_olevel.jpg, blog_study.jpg
- campus_atmosphere.jpg, classroom.jpg, contact_hero.jpg
- director.jpg, head_programmes.jpg, student_support.jpg, hero_students.jpg, student_writing_banner.jpg
- programme_alevel.jpg, programme_international.jpg, programme_olevel.jpg, programme_utme.jpg
- programmes_hero.jpg, resource_centre.jpg, resources_hero.jpg
- centre_building.svg, pathway-hero.svg
- exam-logos/ and pathway-logos/ contain identity/logo assets and must be treated separately from photography.

## Current image-reference map

| Area | Current source references | Audit focus |
|---|---|---|
| Homepage hero | african_students_hero.jpg, classroom.jpg, student_writing_banner.jpg, campus_atmosphere.jpg | Four distinct hero stories; ensure each photograph matches its caption and has usable wide-screen/mobile crops. |
| Homepage programme cards | programme_utme.jpg, programme_olevel.jpg, programme_alevel.jpg, programme_international.jpg | Images should communicate the relevant preparation pathway, not imply unrelated degree disciplines. |
| Homepage centre/facilities | centre_building.svg, student_writing_banner.jpg | Prefer verified University Pathway premises and genuine facilities; do not fabricate institutional photography. |
| About | about_hero.jpg, centre_building.svg, classroom.jpg, resource_centre.jpg, campus_atmosphere.jpg, director.jpg, head_programmes.jpg, student_support.jpg | Highest authenticity requirement. Leadership photographs must be the actual named people; facilities must be real UPEC facilities. |
| Admissions | admissions_hero.jpg | Candidate-focused, welcoming admissions image. |
| Programmes | programmes_hero.jpg and the four programme images | Keep pathway-specific images and captions aligned. |
| Resources | resources_hero.jpg | Communicate study, books, digital learning and academic resources. |
| Student authentication | auth_student.jpg, african_students_hero.jpg, student_support.jpg, student_writing_banner.jpg, classroom.jpg, campus_atmosphere.jpg | Separate sign-in, registration, recovery and verification contexts where appropriate; avoid reusing one generic photo for every auth state. |
| Gallery | Reuses homepage, programme, classroom and resource images, plus centre_building.svg | Gallery should show actual approved gallery content, not simply repeat marketing images as if they were documentary campus photographs. |
| Student portal | campus_atmosphere.jpg; user-uploaded student passport photo | Portal backdrop should be subtle; student portraits remain user-provided private content. |
| Examination logos | exam-logos/* | Official identity marks, not decorative photography. Preserve aspect ratio and verify the correct body/logo pairing. |
| Header identity | pathway-logos/pathway-header.png | Preserve approved logo artwork; do not recolour or replace it with a generated mark. |
| CMS media/gallery | Dynamic records managed by AdminWebsiteContentPage.tsx | Audit every uploaded item's subject, title, alt text, category, crop and publication status. Dynamic blog cover images also need review. |

## Confirmed source-level issues to investigate

1. Several photographs are reused across multiple high-visibility contexts, including the homepage, gallery and authentication pages. Reuse is not automatically wrong, but it should be deliberate and limited.
2. The Gallery page currently includes programme and marketing assets alongside facility/student-life categories. These should not be presented as documentary campus photographs unless the images truly depict those things.
3. About-page leadership and facilities images require identity/location verification. A generic stock portrait must never be presented as the director or head of programmes.
4. The four programme cards represent UTME, O'Level, A'Level and international pathways in the current implementation. They are not individual degree-discipline cards, so images should reflect the pathway and learner activity.
5. Dynamic CMS media and blog images are not all represented by the static local image list. Their records and uploaded files need a separate content-level review.
6. Examination body logos must be audited independently from photographs; use authentic marks and never generated lookalikes.

## Replacement acceptance checklist

- The visible subject genuinely matches the page, card title and caption.
- People and locations are authentic where the image makes an institutional claim.
- Wardrobe follows the navy/white base with restrained crimson/gold accents.
- The image is sharp at its largest rendered size and has a suitable source resolution.
- Landscape, portrait and mobile crops preserve faces and the important subject.
- No embedded text, watermark, unrelated brand mark or misleading examination logo.
- The image has useful alternative text; decorative images use empty alt text.
- The file is appropriately compressed and served in a modern format where supported.
- A fallback exists for failed image loads.
- The asset has clear usage rights and is stored in the project/media library rather than relying on an unstable third-party hotlink.

## Review limitation

This inventory was produced by tracing source references and CMS upload flows. The GitHub file-content interface returned source text but does not expose the JPEG/PNG binary pixels for visual inspection. Therefore no existing photograph is marked as visually approved or condemned yet. The next pass must inspect the actual image files/contact sheet and current CMS media, then map each approved replacement to its exact usage before editing the live references.

## Implemented modern photography references

The following verified, watermark-free stock-photo source pages are now used as direct image CDN references in the public/student experience. Images are served at responsive widths to avoid loading original full-resolution files unnecessarily.

| Image role | Source | Photographer / notes |
|---|---|---|
| Contemporary African classroom | https://www.pexels.com/photo/african-classroom-with-students-and-teacher-30058872/ | Khalifa Yahaya; 7299 × 4871; Pexels free-use listing. |
| Exam preparation / writing | https://www.pexels.com/photo/student-cheating-during-an-exam-7092395/ | RDNE Stock project; 6720 × 4480; Pexels free-use listing. |
| Student in a library | https://www.pexels.com/photo/a-man-in-white-shirt-leaning-on-the-shelf-while-holding-a-book-9158364/ | Mikhail Nilov; 3726 × 5590; Pexels free-use listing. |
| Students studying together | https://www.pexels.com/photo/black-students-sitting-on-floor-during-exam-preparation-together-6281827/ | Monstera Production; 3648 × 5472; Pexels free-use listing. |
| Contemporary lecture | https://unsplash.com/photos/students-listen-to-a-lecture-in-a-classroom-8c0ndhIXDzQ | Unsplash License; wide lecture-room composition. |

The public pages use the direct Pexels/Unsplash image CDN URLs. Pexels encourages photographer credit even though it is not mandatory; source details are retained here for editorial traceability. Pexels' own documentation describes the photo metadata and multiple image-size variants, and its help centre recommends linking the photographer name to the photo. See https://www.pexels.com/api/documentation/ and https://help.pexels.com/hc/en-us/articles/360042790533-What-s-the-appropriate-way-to-give-credit-to-the-photographer.

### Implementation notes

- Updated homepage hero and programme cards, programme page hero/cards, authentication states, admissions hero, resources hero, About page editorial imagery and student portal backdrop.
- Preserved named leadership portraits, actual centre/building artwork, exam-board logos, pathway logo and user-uploaded profile photos.
- Removed hard-coded generic stock images from the Gallery page. It now shows only approved media published through the CMS gallery endpoint; until real gallery media is published, it displays a clear empty state instead of implying stock photos are actual campus documentation.
- Image URLs are externally hosted. The site therefore needs access to Pexels/Unsplash CDNs. For stronger production resilience and control, download and optimize the approved originals into the site's own public media storage in a later asset-packaging pass.
- Visual approval still requires a browser review at desktop, tablet and mobile breakpoints, including focal-point/crop checks. The source references and license pages were checked, but no claim is made that every crop has already passed live visual QA.
