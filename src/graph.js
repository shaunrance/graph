// graph.js: Handles D3 graph visualization, node/link data, and graph events

let categories = {};
let nodes = [];
let links = [];
let graphData = {};
let simulation, link, node, label;

window.addNodeButton = document.getElementById("add-node-btn"); // Corrected ID

const svg = d3.select("#network-svg");

// Utility function to get the current SVG size (responsive)
function getSvgSize() {
  const el = svg.node();
  return {
    width: el.clientWidth || +svg.attr("width"),
    height: el.clientHeight || +svg.attr("height")
  };
}

let zoomContainer = svg.append("g").attr("class", "zoom-container");

// --- ARROW MARKER DEFINITION ---
svg.append("defs").append("marker")
  .attr("id", "arrowhead")
  .attr("viewBox", "-0 -5 10 10")
  .attr("refX", 45)
  .attr("refY", 0)
  .attr("orient", "auto")
  .attr("markerWidth", 6)
  .attr("markerHeight", 6)
  .attr("xoverflow", "visible")
  .append("svg:path")
  .attr("d", "M 0,-5 L 10,0 L 0,5")
  .attr("fill", "#FFFFFF")
  .style("stroke", "none");

// Zoom behavior
const zoom = d3.zoom()
  .scaleExtent([0.1, 5])
  .on("zoom", function(event) {
    svg.select("g.zoom-container").attr("transform", event.transform);
  });
svg.call(zoom);

/**
 * Hand tuning tip:
 * - To make the graph denser, decrease link distance and reduce (make less negative) charge strength.
 * - Add or adjust collide/radial forces for fine control of node clustering.
 * - You may want to expose these values via UI sliders for real-time experimentation.
 */
function restartSimulation() {
  // Remove old elements before re-rendering
  zoomContainer.selectAll(".link").remove();
  zoomContainer.selectAll(".node").remove();
  zoomContainer.selectAll(".label").remove();

  // Get current SVG width and height for simulation
  const { width, height } = getSvgSize();

  simulation = d3.forceSimulation(nodes)
    .force("link", d3.forceLink(links)
      .id(d => d.id)
      .distance(80)
    )
    .force("charge", d3.forceManyBody()
      .strength(-100)
    )
    .force("center", d3.forceCenter(width / 2, height / 2))
    .force("collide", d3.forceCollide(22))
    .force("radial", d3.forceRadial(
      Math.min(width, height) / 2.5, width / 2, height / 2
    ).strength(0.03));

  link = zoomContainer.append("g")
    .attr("stroke", "#FFFFFF")
    .attr("stroke-opacity", 0.6)
    .selectAll("line")
    .data(links)
    .join("line")
    .attr("class", "link")
    .attr("marker-end", "url(#arrowhead)")
    .on("click", function(event, d) {
      const src = nodes.find(n => n.id === (typeof d.source === "object" ? d.source.id : d.source)) || d.source;
      const tgt = nodes.find(n => n.id === (typeof d.target === "object" ? d.target.id : d.target)) || d.target;
      window.openSidebar("Link: " + (src.label || src.id) + " → " + (tgt.label || tgt.id), d, nodes, links, categories);
    });

  node = zoomContainer.append("g")
    .attr("stroke", "#fff")
    .attr("stroke-width", 1.5)
    .selectAll("circle")
    .data(nodes)
    .join("circle")
    .attr("r", 20)
    .attr("class", "node")
    .attr("fill", function(d) { return categories[d.category] || "#ccc"; })
    .on("click", function(event, d) { 
      window.openSidebar("Product: " + (d.label || d.id), d, nodes, links, categories); 
      event.stopPropagation();
    })
    // --- Begin Tooltip Events ---
    .on("mouseover", function(event, d) {
      const tooltip = document.getElementById('graph-tooltip');
      if (d.description && d.description.trim() !== "") {
        tooltip.textContent = d.description;
      } else {
        tooltip.textContent = "(No description)";
      }
      tooltip.style.display = "block";
      tooltip.style.left = (event.pageX + 14) + "px";
      tooltip.style.top = (event.pageY + 8) + "px";
    })
    .on("mousemove", function(event) {
      const tooltip = document.getElementById('graph-tooltip');
      tooltip.style.left = (event.pageX + 14) + "px";
      tooltip.style.top = (event.pageY + 8) + "px";
    })
    .on("mouseout", function(event, d) {
      const tooltip = document.getElementById('graph-tooltip');
      tooltip.style.display = "none";
    })
    // --- End Tooltip Events ---
    .call(d3.drag()
      .on("start", dragstarted)
      .on("drag", dragged)
      .on("end", dragended));

  label = zoomContainer.append("g")
    .selectAll("text")
    .data(nodes)
    .join("text")
    .attr("class", "label")
    .text(function(d) { return d.label || d.id; });

  simulation.on("tick", function() {
    link.attr("x1", function(d) {
          return (typeof d.source === 'object' ? d.source.x : nodes.find(n=>n.id===d.source).x);
        })
        .attr("y1", function(d) {
          return (typeof d.source === 'object' ? d.source.y : nodes.find(n=>n.id===d.source).y);
        })
        .attr("x2", function(d) {
          return (typeof d.target === 'object' ? d.target.x : nodes.find(n=>n.id===d.target).x);
        })
        .attr("y2", function(d) {
          return (typeof d.target === 'object' ? d.target.y : nodes.find(n=>n.id===d.target).y);
        });

    node.attr("cx", function(d) { return d.x; })
        .attr("cy", function(d) { return d.y; });

    label.attr("x", function(d) { return d.x; })
         .attr("y", function(d) { return d.y + 30; });
  });
}

function dragstarted(event, d) {
  if (!event.active) simulation.alphaTarget(0.3).restart();
  d.fx = d.x;
  d.fy = d.y;
}

function dragged(event, d) {
  d.fx = event.x;
  d.fy = event.y;
}

function dragended(event, d) {
  if (!event.active) simulation.alphaTarget(0);
  d.fx = null;
  d.fy = null;
}

// Save staged data only after the server confirms it. Version checks protect other editors.
let saving = false;
function snapshotGraph() {
  return {
    categories:{...categories},
    nodes:nodes.map(n => Object.fromEntries(['id','label','category','url','designer','pm','eng','description','updated'].map(k => [k,n[k] || '']))),
    links:links.map(l => ({source:typeof l.source === 'object'?l.source.id:l.source,target:typeof l.target === 'object'?l.target.id:l.target,description:l.description || ''}))
  };
}
function applySavedGraph(data) {
  const positions = new Map(nodes.map(n => [n.id,{x:n.x,y:n.y,vx:n.vx,vy:n.vy}]));
  graphData = data;
  categories = window.categories = data.categories;
  nodes = window.nodes = data.nodes.map(n => ({...n,...positions.get(n.id)}));
  links = window.links = data.links.map(l => ({...l}));
  restartSimulation();
}
async function persistChange(data) {
  if (!window.graphEditable || saving) return false;
  saving=true;
  saveDescriptionButton.disabled=deleteNodeButton.disabled=true;
  try {
    await saveGraphData(data);
    applySavedGraph(data);
    return true;
  } catch(error) {
    alert(error.message);
    return false;
  } finally {
    saving=false;
    saveDescriptionButton.disabled=deleteNodeButton.disabled=false;
  }
}
window.saveDescription = async function() {
  const selected=window.selectedElement;
  if (!selected || !window.graphEditable) return false;
  const data=snapshotGraph();
  // Links have no id; editing one changes its description only.
  if (!selected.id) {
    const source=typeof selected.source==='object'?selected.source.id:selected.source;
    const target=typeof selected.target==='object'?selected.target.id:selected.target;
    const link=data.links.find(l => l.source===source && l.target===target);
    if (!link) return false;
    link.description=descriptionInput.value;
  } else {
    const updated={id:selected.id,label:nameInput.value,category:categorySelect.value,url:urlInput.value,
      designer:designerInput.value,pm:pmInput.value,eng:engInput.value,description:descriptionInput.value,updated:new Date().toLocaleString()};
    const index=data.nodes.findIndex(n => n.id===selected.id);
    if(index===-1) data.nodes.push(updated); else data.nodes[index]=updated;
    const connections=Array.from(connectToSelect.querySelectorAll('input:checked')).map(i => i.value);
    const oldLinks=data.links;
    data.links=oldLinks.filter(l => l.source!==selected.id);
    for(const target of connections) {
      const previous=oldLinks.find(l => l.source===selected.id && l.target===target);
      data.links.push(previous || {source:selected.id,target,description:''});
    }
  }
  return persistChange(data);
};
window.deleteSelectedNode = async function() {
  const selected=window.selectedElement;
  if (!selected || !window.graphEditable) return false;
  if(!confirm(`Delete ${selected.label || 'this connection'}?`)) return false;
  const data=snapshotGraph();
  if (selected.id) {
    data.nodes=data.nodes.filter(n => n.id!==selected.id);
    data.links=data.links.filter(l => l.source!==selected.id && l.target!==selected.id);
  } else {
    const source=typeof selected.source==='object'?selected.source.id:selected.source;
    const target=typeof selected.target==='object'?selected.target.id:selected.target;
    data.links=data.links.filter(l => l.source!==source || l.target!==target);
  }
  if(await persistChange(data)) {window.closeSidebar();return true;}
  return false;
};

window.categories = categories; // For sidebar.js to access
window.nodes = nodes;
window.links = links;

document.addEventListener("DOMContentLoaded", function() {
  loadGraphData().then(function(data) {
    graphData = data;
    categories = window.categories = data.categories || {};
    nodes = window.nodes = (data.nodes || []).map(n => Object.assign({}, n));
    links = window.links = (data.links || []).map(l => Object.assign({}, l));
    window.populateCategorySelect(categories);
    restartSimulation();
  }).catch(function(e) {
    window.addNodeButton.disabled = true;
    categories = window.categories = {};
    nodes = window.nodes = [];
    links = window.links = [];
    graphData = { categories: {}, nodes: [], links: [] };
    window.populateCategorySelect(categories);
    restartSimulation();
    alert("Could not load graph data: " + e);
  });

  window.addNodeButton.addEventListener("click", function(event) {
    if (!window.graphEditable) return;
    event.stopPropagation();
    const { width, height } = getSvgSize();
    const newNode = {
      id: crypto.randomUUID(),
      label: "Node " + (nodes.length + 1),
      category: Object.keys(categories)[0] || "",
      url: "",
      designer: "",
      pm: "",
      eng: "",
      description: "",
      updated: "",
      x: width / 2 + Math.random() * 100 - 50,
      y: height / 2 + Math.random() * 100 - 50
    };
    window.openSidebar("New Product", newNode, nodes, links, categories);
  });
});

// On window resize, update simulation center and radial forces
window.addEventListener('resize', () => {
  const { width, height } = getSvgSize();
  if (simulation) {
    simulation.force("center", d3.forceCenter(width / 2, height / 2));
    simulation.force("radial", d3.forceRadial(
      Math.min(width, height) / 2.5, width / 2, height / 2
    ).strength(0.03));
    simulation.alpha(0.4).restart();
  }
});
