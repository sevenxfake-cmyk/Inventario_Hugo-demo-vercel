/* Hoja de conteo de un único andamio. Se genera íntegramente en el navegador. */
window.RackExcel=(()=>{
  'use strict';
  const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const encoder=new TextEncoder();
  const prolog='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns='http://schemas.openxmlformats.org';
  const main=ns+'/spreadsheetml/2006/main', rel=ns+'/officeDocument/2006/relationships';
  const xml=value=>String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'')
    .replace(/_x[0-9a-f]{4}_/gi,m=>'_x005F_'+m.slice(1))
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

  // ZIP sin compresión. Cada parte OOXML lleva tamaño y CRC en ambos directorios.
  function pack(files){
    const parts=[],directory=[];
    let offset=0;
    const u16=n=>[n&255,n>>>8&255],u32=n=>[...u16(n),...u16(n>>>16)];
    for(const [path,data] of Object.entries(files)){
      const name=encoder.encode(path),bytes=typeof data==='string'?encoder.encode(prolog+data):data;
      let crc=-1;
      for(const byte of bytes){
        crc^=byte;
        for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
      }
      const common=[20,0,0,0,0,0,0,0,33,0,...u32(~crc),...u32(bytes.length),...u32(bytes.length),...u16(name.length),0,0];
      const header=new Uint8Array([80,75,3,4,...common,...name]);
      parts.push(header,bytes);
      directory.push(new Uint8Array([80,75,1,2,20,0,...common,0,0,0,0,0,0,0,0,0,0,...u32(offset),...name]));
      offset+=header.length+bytes.length;
    }
    const count=u16(directory.length),length=directory.reduce((n,part)=>n+part.length,0);
    return new Blob([...parts,...directory,new Uint8Array([80,75,5,6,0,0,0,0,...count,...count,...u32(length),...u32(offset),0,0])],{type:mime});
  }

  const styles=`<styleSheet xmlns="${main}">
    <fonts count="4">${[['132F2B',10],['FFFFFF',16],['006B4C',11],['FFFFFF',10]].map(([color,size],i)=>
      `<font>${i?'<b/>':''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Calibri"/></font>`).join('')}</fonts>
    <fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    ${['05382F','E6F6EE','006B4C','F5F8F7','F1FBD9'].map(c=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills>
    <borders count="2"><border/><border>${['left','right','top','bottom'].map(k=>`<${k} style="thin"><color rgb="FFD1DFD9"/></${k}>`).join('')}</border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="9">${[[0,0],[1,2],[2,3],[3,4],[0,0,1],[0,5,1],[2,3,1],[0,6,1],[0,0,1]].map(([font,fill,border=0],i)=>
      `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${[3,6,7,8].includes(i)?'center':'left'}" vertical="center" wrapText="1"/></xf>`).join('')}</cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`;

  function sheet({company,warehouse,rack,levels,products,draft},date,logo){
    const rows=[];
    function row(values,formats,height){
      const n=rows.length+1;
      const cells=values.map((value,i)=>{
        const attrs=`r="${'ABCDEFG'[i]}${n}" s="${formats[i]}"`;
        if(value==null)return `<c ${attrs}/>`;
        if(typeof value==='number')return `<c ${attrs}><v>${value}</v></c>`;
        return `<c ${attrs} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
      });
      rows.push(`<row r="${n}" ht="${height}" customHeight="1">${cells.join('')}</row>`);
    }
    row([null,`  EurekaClean   /   Conteo físico${draft?'   ·   BORRADOR':''}`],[2,1],38);
    row(['  '+company+'   /   '+warehouse],[2],company.length+warehouse.length>95?44:23);
    row(['  '+rack+'    ·    '+levels.length+(levels.length===1?' nivel':' niveles')+'    ·    '+date],[2],rack.length>65?38:23);
    row(['  Responsable ___________________________________      Fecha de conteo ____ / ____ / ______      Anota 0 si no hay unidades.'],[0],24);
    row(['N.º','Nivel','Código','Producto','Unidad','Cantidad','Observaciones'],Array(7).fill(3),25);
    const groups=new Map(levels.map(level=>[level,[]]));
    for(const p of products)groups.get(p.level).push(p);
    for(const [level,items] of groups){
      // Los niveles vacíos también tienen espacio para anotar productos a mano.
      if(!items.length)items.push({},{},{});
      for(const item of items){
        const stripe=rows.length%2?4:5;
        const lines=Math.max(1,Math.ceil((item.name?.length||0)/48),Math.ceil(level.length/10),Math.ceil((item.sku?.length||0)/15));
        row([rows.length-4,level,item.sku,item.name,item.unit,null,null],[8,6,stripe,stripe,8,7,4],Math.max(24,lines*15+6));
      }
    }
    const end=rows.length;
    return `<worksheet xmlns="${main}" xmlns:r="${rel}">
      <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
      <dimension ref="A1:G${end}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <sheetFormatPr defaultRowHeight="15"/>
      <cols>${[7,13,19,55,14,15,32].map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols>
      <sheetData>${rows.join('')}</sheetData>
      <autoFilter ref="A5:G${end}"/>
      <mergeCells count="4"><mergeCell ref="B1:G1"/><mergeCell ref="A2:G2"/><mergeCell ref="A3:G3"/><mergeCell ref="A4:G4"/></mergeCells>
      <dataValidations count="1"><dataValidation type="decimal" operator="greaterThanOrEqual" allowBlank="1" showErrorMessage="1" error="Ingresa una cantidad igual o mayor que cero." sqref="F6:F${end}"><formula1>0</formula1></dataValidation></dataValidations>
      <pageMargins left="0.25" right="0.25" top="0.35" bottom="0.5" header="0.15" footer="0.22"/>
      <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
      <headerFooter><oddFooter>&amp;LEureka Clean&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter>
      ${logo?'<drawing r:id="rId1"/>':''}
    </worksheet>`;
  }

  const relationships=(...links)=>`<Relationships xmlns="${ns}/package/2006/relationships">${links.map(([type,target],i)=>
    `<Relationship Id="rId${i+1}" Type="${rel}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
  const drawing=`<xdr:wsDr xmlns:xdr="${ns}/drawingml/2006/spreadsheetDrawing" xmlns:a="${ns}/drawingml/2006/main" xmlns:r="${rel}">
    <xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>105000</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>42000</xdr:rowOff></xdr:from>
    <xdr:ext cx="265000" cy="399500"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Eureka Clean"/><xdr:cNvPicPr/></xdr:nvPicPr>
    <xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
    <xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>
  </xdr:wsDr>`;

  async function download(data){
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    let logo;
    try{
      const response=await fetch('/assets/eureka.png');
      if(response.ok){
        const bytes=new Uint8Array(await response.arrayBuffer());
        if(bytes[0]===137&&bytes[1]===80)logo=bytes;
      }
    }catch{/* Sin conexión se mantiene la cabecera de texto. */}
    const files={
      '[Content_Types].xml':`<Types xmlns="${ns}/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/xl/workbook.xml" ContentType="${mime}.main+xml"/>
        <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
        <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
        ${logo?'<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>':''}
      </Types>`,
      '_rels/.rels':relationships(['officeDocument','xl/workbook.xml']),
      'xl/workbook.xml':`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Conteo" sheetId="1" r:id="rId1"/></sheets>
        <definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">Conteo!$1:$5</definedName></definedNames></workbook>`,
      'xl/_rels/workbook.xml.rels':relationships(['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']),
      'xl/styles.xml':styles,
      'xl/worksheets/sheet1.xml':sheet(data,date.split('-').reverse().join('/'),logo)
    };
    if(logo){
      files['xl/media/eureka.png']=logo;
      files['xl/worksheets/_rels/sheet1.xml.rels']=relationships(['drawing','../drawings/drawing1.xml']);
      files['xl/drawings/drawing1.xml']=drawing;
      files['xl/drawings/_rels/drawing1.xml.rels']=relationships(['image','../media/eureka.png']);
    }
    const safe=name=>name.trim().replace(/[\\/:*?"<>|\x00-\x1f]+/g,'-').slice(0,80);
    const link=document.createElement('a');
    link.download=`${safe(data.warehouse)} - ${safe(data.rack)} - ${date}${data.draft?' - borrador':''}.xlsx`;
    link.href=URL.createObjectURL(pack(files));
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  return {download};
})();
