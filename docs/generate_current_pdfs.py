#!/usr/bin/env python3
"""Render the four current Markdown guides as printable, linked A4 PDFs.

Requires reportlab and DejaVu Sans. Historical version-specific PDFs are not
rewritten. Run from any directory; outputs replace the current PDF paths.
"""
from pathlib import Path
import re
from xml.sax.saxutils import escape, quoteattr
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, LongTable, TableStyle, KeepTogether, PageBreak

DOCS=Path(__file__).resolve().parent
FONT=Path('/usr/share/fonts/truetype/dejavu')
for n,f in [('QSans','DejaVuSans.ttf'),('QSansBold','DejaVuSans-Bold.ttf'),('QSansItalic','DejaVuSans-Oblique.ttf'),('QSansBoldItalic','DejaVuSans-BoldOblique.ttf'),('QMono','DejaVuSansMono.ttf')]:
    pdfmetrics.registerFont(TTFont(n,str(FONT/f)))
pdfmetrics.registerFontFamily('QSans',normal='QSans',bold='QSansBold',italic='QSansItalic',boldItalic='QSansBoldItalic')
navy=colors.HexColor('#172b42')
teal=colors.HexColor('#0b6c76')
grey=colors.HexColor('#425970')
line=colors.HexColor('#cbd6de')
bg=colors.HexColor('#eff5f6')
base='https://github.com/Blakesmith-Intel/Q-Scope/blob/main/docs/'

def clean(s):
    return s.replace('\u2011','-').replace('\u2013','-').replace('\u2014','-').replace('\u00a0',' ')

def inline(s):
    # Hold inline code and links apart from emphasis and XML escaping.
    holders=[]
    def stash(x):
        holders.append(x);return f'ZZQTAG{len(holders)-1}ZZ'
    s=clean(s)
    s=re.sub(r'`([^`]+)`',lambda m:stash('<font face="QMono" size="8.5" color="#234c65">'+escape(m[1])+'</font>'),s)
    def link(m):
        url=m[2]
        if not re.match(r'https?://',url):url=base+url
        return stash('<link href='+quoteattr(url)+' color="#0b6c76">'+escape(m[1])+'</link>')
    s=re.sub(r'\[([^\]]+)\]\(([^)]+)\)',link,s)
    s=escape(s)
    s=re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',s)
    s=re.sub(r'(?<!\*)\*([^*]+)\*(?!\*)',r'<i>\1</i>',s)
    for i,h in enumerate(holders):s=s.replace('ZZQTAG'+str(i)+'ZZ',h)
    return s

def build(source,name,title,compact=False):
    W,H=A4
    margin=36 if compact else 44
    width=W-2*margin
    sz=8.7 if compact else 10.2
    st={
        'body':ParagraphStyle('body',fontName='QSans',fontSize=sz,leading=sz*1.44,textColor=navy,spaceAfter=5 if compact else 7,splitLongWords=1),
        'title':ParagraphStyle('title',fontName='QSansBold',fontSize=24 if compact else 30,leading=29 if compact else 36,textColor=navy,spaceAfter=5),
        'subtitle':ParagraphStyle('subtitle',fontName='QSansBold',fontSize=10.0,leading=14,textColor=teal,spaceAfter=11 if compact else 16),
        'h2':ParagraphStyle('h2',fontName='QSansBold',fontSize=13 if compact else 15.5,leading=17 if compact else 20,textColor=teal,spaceBefore=8 if compact else 11,spaceAfter=4 if compact else 6,keepWithNext=True),
        'h3':ParagraphStyle('h3',fontName='QSansBold',fontSize=10.4 if compact else 11.9,leading=14 if compact else 16,textColor=navy,spaceBefore=6 if compact else 9,spaceAfter=4,keepWithNext=True),
        'table':ParagraphStyle('table',fontName='QSans',fontSize=8.15 if compact else 8.9,leading=11.2 if compact else 12.6,textColor=navy,splitLongWords=1),
        'header':ParagraphStyle('header',fontName='QSansBold',fontSize=8.15 if compact else 8.9,leading=11.2 if compact else 12.6,textColor=colors.white,splitLongWords=1),
        'bullet':ParagraphStyle('bullet',fontName='QSans',fontSize=sz,leading=sz*1.44,textColor=navy,leftIndent=12,firstLineIndent=-11,spaceAfter=4 if compact else 6),
        'quote':ParagraphStyle('quote',fontName='QSans',fontSize=sz,leading=sz*1.44,textColor=navy,leftIndent=10,rightIndent=10,backColor=bg,borderPadding=7,spaceBefore=6,spaceAfter=10),
        'mono':ParagraphStyle('mono',fontName='QMono',fontSize=8.4,leading=11.2,textColor=navy,backColor=bg,borderPadding=5,spaceAfter=5,splitLongWords=1),
    }
    story=[Paragraph(title,st['title']),Paragraph('CURRENT OPERATIONAL EDITION  |  1 JANUARY 2027 AEST',st['subtitle'])]
    def para(s,sty='body'):return Paragraph(inline(s),st[sty])
    lines=source.read_text().splitlines()
    i=0
    while i<len(lines):
        l=lines[i].strip()
        if not l or l=='---' or l.startswith('# '):i+=1;continue
        if l=='<!-- pdf-page-break -->':story.append(PageBreak());i+=1;continue
        if l.startswith('|'):
            rows=[]
            while i<len(lines) and lines[i].strip().startswith('|'):
                cells=[c.strip() for c in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r'[: -]+',c or '-') for c in cells): rows.append(cells)
                i+=1
            n=len(rows[0]);assert all(len(r)==n for r in rows),(source,rows)
            weights=([.26,.74] if n==2 else [.24,.52,.24] if n==3 else [1/n]*n)
            data=[[para(c,'header' if j==0 else 'table') for c in row] for j,row in enumerate(rows)]
            t=LongTable(data,colWidths=[width*x for x in weights],repeatRows=1,hAlign='LEFT',splitByRow=1,splitInRow=1)
            t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),teal),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,bg]),('LINEBELOW',(0,0),(-1,-1),.35,line),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),6),('RIGHTPADDING',(0,0),(-1,-1),6),('TOPPADDING',(0,0),(-1,-1),4 if compact else 6),('BOTTOMPADDING',(0,0),(-1,-1),4 if compact else 6)]))
            story.extend([t,Spacer(1,7)]);continue
        if l.startswith('```'):
            i+=1
            while i<len(lines) and not lines[i].strip().startswith('```'):
                story.append(Paragraph(escape(clean(lines[i])),st['mono']));i+=1
            i+=1;continue
        if l.startswith('## '):story.append(para(l[3:],'h2'))
        elif l.startswith('### '):story.append(para(l[4:],'h3'))
        elif l.startswith('#### '):story.append(para(l[5:],'h3'))
        elif l.startswith('> '):story.append(para(l[2:],'quote'))
        elif l.startswith('- '):story.append(para('• '+l[2:],'bullet'))
        elif re.match(r'^\d+\. ',l):story.append(para(l,'bullet'))
        else:story.append(para(l))
        i+=1
    def footer(c,doc):
        c.setStrokeColor(line);c.line(margin,H-32,W-margin,H-32);c.line(margin,30,W-margin,30)
        c.setFont('QSansBold',9);c.setFillColor(teal);c.drawString(margin,H-24,'Q-SCOPE')
        c.setFont('QSans',8);c.setFillColor(grey);c.drawRightString(W-margin,H-24,'QUEENSLAND SITUATIONAL AWARENESS')
        c.drawString(margin,18,'01 JAN 2027 AEST  |  Operational sustainment')
        c.drawRightString(W-margin,18,f'{title}  •  {doc.page}')
    doc=SimpleDocTemplate(str(DOCS/name),pagesize=A4,leftMargin=margin,rightMargin=margin,topMargin=44,bottomMargin=42,title='Q-SCOPE | '+title,author='Q-SCOPE',pageCompression=1)
    doc.build(story,onFirstPage=footer,onLaterPages=footer)

if __name__=='__main__':
    for md,pdf,title,compact in [
      ('OPERATOR_GUIDE_CURRENT.md','QScope_Operator_Guide.pdf','Operator guide',False),
      ('DEVELOPMENT_HANDOVER_CURRENT.md','QScope_Developer_Handover.pdf','Developer handover',False),
      ('Q_SCOPE_FAQ_TROUBLESHOOTING.md','QScope_FAQ_Troubleshooting.pdf','FAQ & troubleshooting',False),
      ('OPERATOR_QUICK_REFERENCE_CURRENT.md','Q_SCOPE_OPERATOR_QUICK_REFERENCE.pdf','Operator quick reference',True)]:
        build(DOCS/md,pdf,title,compact)
