import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { sankey, sankeyLeft, sankeyLinkHorizontal } from 'd3-sankey';
import { useTheme } from '@mui/material/styles';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import { ZoomIn, ZoomOut, CenterFocusStrong } from '@mui/icons-material';

interface SankeyData {
  nodes: { id: string; name: string; category?: string }[];
  links: { source: string; target: string; value: number }[];
}

interface SankeyDiagramProps {
  data: SankeyData;
  width?: number;
  height?: number;
}

const NODE_PADDING = 18;
const MIN_CHART_WIDTH = 960;
const CATEGORY_COLORS = ['#739ed1', '#589ca8', '#8a88be', '#557ca5', '#92b2ca', '#7d8ca0', '#6d9bad', '#a39bbc'];

const SankeyDiagram: React.FC<SankeyDiagramProps> = ({ 
  data, 
  width,
  height
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(1200);
  const chartWidth = width ?? Math.max(MIN_CHART_WIDTH, Math.floor(containerWidth));
  const [currentZoom, setCurrentZoom] = useState(1);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === 'dark';

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const updateWidth = () => {
      if (container.clientWidth) setContainerWidth(container.clientWidth);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const categoryCounts = new Map<string | undefined, number>();
  for (const node of data.nodes) {
    categoryCounts.set(node.category, (categoryCounts.get(node.category) ?? 0) + 1);
  }
  const chartHeight = Math.max(height ?? 620, 280 + Math.max(0, ...categoryCounts.values()) * (NODE_PADDING + 5));

  useEffect(() => {
    const svgElement = svgRef.current;
    if (!svgElement || !data.nodes.length || !data.links.length) return;

    const svg = d3.select(svgElement);
    svg.selectAll("*").remove();

    const margin = {
      top: 24,
      right: Math.min(285, chartWidth * 0.24),
      bottom: 24,
      left: 16,
    };
    const innerWidth = chartWidth - margin.left - margin.right;
    const innerHeight = chartHeight - margin.top - margin.bottom;
    const labelGap = 8;
    const nodeWidth = 12;
    const sankeyGenerator = sankey<SankeyData['nodes'][number], object>()
      .nodeId((node) => node.id)
      .nodeAlign(sankeyLeft)
      .iterations(0) // Keep category order and distribute each column vertically.
      .nodeWidth(nodeWidth)
      .nodePadding(NODE_PADDING)
      .extent([[0, 0], [innerWidth, innerHeight]]);

    const { nodes, links } = sankeyGenerator({
      nodes: data.nodes.map((node) => ({ ...node })),
      links: data.links.map((link) => ({ ...link })),
    });
    const parentColors = new Map(data.nodes
      .filter((node) => node.category === 'expense-parent')
      .map((node, index) => [node.id, CATEGORY_COLORS[index % CATEGORY_COLORS.length]]));
    const getNodeColor = (node: typeof nodes[number]): string => {
      if (node.category === 'income') return '#52a86a';
      if (node.category === 'intermediate') return '#8696a6';
      if (node.category === 'expense-child') {
        const parent = node.targetLinks?.[0]?.source;
        return typeof parent === 'object' ? parentColors.get(parent.id) ?? '#9e9e9e' : '#9e9e9e';
      }
      return parentColors.get(node.id) ?? '#9e9e9e';
    };

    // Theme-aware colors
    const linkOpacity = isDarkMode ? 0.39 : 0.34;
    const textColor = isDarkMode ? '#e0e0e0' : '#333';
    const nodeStrokeColor = isDarkMode ? 'rgba(255, 255, 255, 0.3)' : 'rgba(0, 0, 0, 0.3)';

    const zoomLayer = svg.append("g");
    const g = zoomLayer.append("g").attr("transform", `translate(${margin.left},${margin.top})`);
    const zoomBehavior = zoom<SVGSVGElement, unknown>()
      .extent([[0, 0], [chartWidth, chartHeight]])
      .scaleExtent([0.3, 4])
      .filter((event) => !event.button && (event.type !== 'wheel' || event.ctrlKey))
      .on('zoom', (event) => {
        zoomLayer.attr('transform', event.transform);
        setCurrentZoom(event.transform.k);
      });

    zoomBehaviorRef.current = zoomBehavior;
    svg
      .attr("width", chartWidth)
      .attr("height", chartHeight)
      .attr("viewBox", `0 0 ${chartWidth} ${chartHeight}`)
      .style("cursor", "grab")
      .call(zoomBehavior)
      .call(zoomBehavior.transform, zoomIdentity)
      .on("dblclick.zoom", null);

    const totalIncome = links.reduce((sum, link) => (
      typeof link.source === 'object' && link.source.category === 'income' ? sum + link.value : sum
    ), 0);
    const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
    const nodeValue = (node: typeof nodes[number]) => {
      if (node.category === 'intermediate' && node.targetLinks?.length) {
        return node.targetLinks.reduce((sum, link) => sum + link.value, 0);
      }
      return node.value ?? 0;
    };
    const showTooltip = (event: MouseEvent, label: string, value: number) => {
      const tooltip = d3.select("body").append("div")
        .attr("class", "sankey-tooltip")
        .style("position", "absolute")
        .style("background", "rgba(0, 0, 0, 0.85)")
        .style("color", "white")
        .style("padding", "8px")
        .style("border-radius", "4px")
        .style("font-size", "12px")
        .style("pointer-events", "none")
        .style("z-index", 1000)
        .style("left", `${event.pageX + 10}px`)
        .style("top", `${event.pageY - 10}px`);
      tooltip.append("strong").text(label);
      tooltip.append("div").text(currency.format(value));
      if (totalIncome > 0) {
        tooltip.append("div").text(`${(value / totalIncome * 100).toFixed(1)}% of total income`);
      }
    };
    const hideTooltip = () => d3.selectAll(".sankey-tooltip").remove();

    g.append("g")
      .selectAll("path")
      .data(links)
      .join("path")
      .attr("d", sankeyLinkHorizontal())
      .attr("stroke", (link) => {
        const branch = typeof link.target === 'object' && link.target.category !== 'intermediate'
          ? link.target : link.source;
        return typeof branch === 'object' ? getNodeColor(branch) : '#9e9e9e';
      })
      .attr("stroke-opacity", linkOpacity)
      .attr("stroke-width", (link) => Math.max(0.75, link.width ?? 0))
      .attr("fill", "none")
      .on("mouseover", function(event, link) {
        d3.select(this).attr("stroke-opacity", 0.8);
        if (typeof link.source === 'object' && typeof link.target === 'object') {
          showTooltip(event, `${link.source.name} → ${link.target.name}`, link.value);
        }
      })
      .on("mouseout", function() {
        d3.select(this).attr("stroke-opacity", linkOpacity);
        hideTooltip();
      });

    const node = g.append("g")
      .selectAll("g")
      .data(nodes)
      .join("g");

    node.append("rect")
      .attr("x", (d) => d.x0 ?? 0)
      .attr("y", (d) => d.y0 ?? 0)
      .attr("height", (d) => Math.max(1, (d.y1 ?? 0) - (d.y0 ?? 0)))
      .attr("width", nodeWidth)
      .attr("fill", getNodeColor)
      .attr("stroke", nodeStrokeColor)
      .attr("stroke-width", 0.5);

    const placeLabelOnRight = (d: typeof nodes[number]) =>
      d.category === 'income' || !d.sourceLinks?.length;
    const columnGap = innerWidth / Math.max(1, ...nodes.map((d) => d.depth ?? 0));

    node.filter((d) => d.category !== 'intermediate').append("text")
      .attr("x", (d) => placeLabelOnRight(d) ? (d.x1 ?? 0) + labelGap : (d.x0 ?? 0) - labelGap)
      .attr("y", (d) => ((d.y1 ?? 0) + (d.y0 ?? 0)) / 2)
      .attr("dy", "0.35em")
      .attr("text-anchor", (d) => placeLabelOnRight(d) ? "start" : "end")
      .attr("font-family", theme.typography.fontFamily ?? "sans-serif")
      .attr("font-size", 13)
      .attr("font-weight", (d) => d.sourceLinks?.length ? 600 : 400)
      .attr("fill", textColor)
      .attr("stroke", theme.palette.background.paper)
      .attr("stroke-width", 3)
      .attr("stroke-linejoin", "round")
      .attr("paint-order", "stroke")
      .text((d) => d.name)
      .each(function(d) {
        const space = placeLabelOnRight(d) && (d.x1 ?? 0) >= innerWidth - 1
          ? margin.right
          : columnGap - nodeWidth;
        const available = space - labelGap - 6;
        let label = d.name;
        while (label.length > 1 && this.getComputedTextLength() > available) {
          label = label.slice(0, -1);
          this.textContent = label + '…';
        }
      });

    node
      .on("mouseover", (event, d) => showTooltip(event, d.name, nodeValue(d)))
      .on("mouseout", hideTooltip)
      .append("title")
      .text((d) => `${d.name}: ${currency.format(nodeValue(d))}`);

    return () => {
      svg.on(".zoom", null);
      hideTooltip();
    };
  }, [data, chartWidth, chartHeight, isDarkMode, theme.palette.background.paper, theme.typography.fontFamily]);

  // Zoom control handlers
  const handleZoomIn = () => {
    if (svgRef.current && zoomBehaviorRef.current) {
      const svg = d3.select(svgRef.current);
      svg.transition().duration(300).call(
        zoomBehaviorRef.current.scaleBy,
        1.3
      );
    }
  };

  const handleZoomOut = () => {
    if (svgRef.current && zoomBehaviorRef.current) {
      const svg = d3.select(svgRef.current);
      svg.transition().duration(300).call(
        zoomBehaviorRef.current.scaleBy,
        0.7
      );
    }
  };

  const handleResetZoom = () => {
    if (svgRef.current && zoomBehaviorRef.current) {
      const svg = d3.select(svgRef.current);
      svg.transition().duration(300).call(
        zoomBehaviorRef.current.transform,
        zoomIdentity
      );
    }
  };

  return (
    <Box 
      ref={containerRef}
      sx={{ 
        width: '100%', 
        minWidth: 0,
        display: 'flex', 
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden'
      }}
    >
      {/* Zoom Controls */}
      <Box
        sx={{
          alignSelf: 'flex-end',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          backgroundColor: isDarkMode ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.95)',
          borderRadius: 1.5,
          padding: '2px 6px'
        }}
      >
        <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>
          Drag to pan · Ctrl + scroll to zoom
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Tooltip title="Zoom Out" placement="right">
            <IconButton size="small" aria-label="Zoom out" onClick={handleZoomOut}>
              <ZoomOut fontSize="small" />
            </IconButton>
          </Tooltip>
          <Typography variant="caption" sx={{ minWidth: 50, textAlign: 'center', fontWeight: 500 }}>
            {Math.round(currentZoom * 100)}%
          </Typography>
          <Tooltip title="Zoom In" placement="right">
            <IconButton size="small" aria-label="Zoom in" onClick={handleZoomIn}>
              <ZoomIn fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
        <Tooltip title="Reset View" placement="right">
          <IconButton size="small" aria-label="Reset view" onClick={handleResetZoom}>
            <CenterFocusStrong fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>
      
      <Box sx={{ overflowX: 'auto' }}>
        <svg
          ref={svgRef}
          role="img"
          aria-label="Income and expenses Sankey diagram"
          style={{ display: 'block', marginInline: 'auto' }}
        />
      </Box>
    </Box>
  );
};

export default SankeyDiagram;
